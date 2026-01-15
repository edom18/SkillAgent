document.addEventListener('DOMContentLoaded', () => {
    const chatHistory = document.getElementById('chat-history');
    const userInput = document.getElementById('user-input');
    const sendBtn = document.getElementById('send-btn');
    const downloadBtn = document.getElementById('download-btn');
    
    let messageHistory = [];
    let currentSkillContent = null;

    // Auto-resize textarea
    userInput.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = (this.scrollHeight) + 'px';
        if (this.value === '') this.style.height = 'auto';
    });

    // Send on Enter (Shift+Enter for newline)
    userInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    sendBtn.addEventListener('click', () => sendMessage());

    // Download functionality
    downloadBtn.addEventListener('click', () => {
        if (!currentSkillContent) return;
        
        const blob = new Blob([currentSkillContent], { type: 'text/markdown' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'SKILL.md';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });

    async function sendMessage(textOverride = null) {
        const text = textOverride || userInput.value.trim();
        if (!text) return;

        // Clear input if it was user-typed
        if (!textOverride) {
            userInput.value = '';
            userInput.style.height = 'auto';
        }

        // Add user message to UI
        appendMessage('user', text);
        messageHistory.push({ role: "user", content: text });

        // Add placeholder for system response
        const responseBubble = appendMessage('system', '');
        let fullResponse = "";

        try {
            const response = await fetch('/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    message: text,
                    history: messageHistory
                })
            });

            if (!response.ok) throw new Error('Network response was not ok');

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            
            // Temporary buffer to handle updates
            let currentTextBuffer = "";

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                
                const chunk = decoder.decode(value, { stream: true });
                fullResponse += chunk;
                
                // Real-time render: Filter out A2UI JSON blocks to avoid showing raw data
                const uiState = processA2UIState(fullResponse);
                
                // Ensure bubble structure has content and loader areas
                let contentArea = responseBubble.querySelector('.content-area');
                let loaderArea = responseBubble.querySelector('.loading-area');
                
                if (!contentArea) {
                    // Initialize structure on first render
                    responseBubble.innerHTML = '';
                    
                    contentArea = document.createElement('div');
                    contentArea.className = 'content-area';
                    responseBubble.appendChild(contentArea);
                    
                    loaderArea = document.createElement('div');
                    loaderArea.className = 'loading-area';
                    loaderArea.style.display = 'none';
                    // Persistent loader HTML
                    loaderArea.innerHTML = '<div class="a2ui-loading"><div class="wave-indicator"><div class="bar"></div><div class="bar"></div><div class="bar"></div></div> 質問項目生成中...</div>';
                    responseBubble.appendChild(loaderArea);
                }

                contentArea.innerHTML = marked.parse(uiState.displayContent);
                loaderArea.style.display = uiState.showLoading ? 'block' : 'none';
                
                scrollToBottom();
            }

            // Final update and history push
            messageHistory.push({ role: "assistant", content: fullResponse });
            
            // Post-processing: Check for special blocks and render UI
            // We use the fullResponse here to ensure we capture the complete block
            checkForSkill(fullResponse);
            checkForA2UI(fullResponse, responseBubble);

        } catch (error) {
            console.error('Error:', error);
            responseBubble.textContent = "Sorry, something went wrong. Please try again.";
        }
    }

    function processA2UIState(text) {
        // Regex to find strictly the START of a potential A2UI block
        // Matches ```, optional lang, whitespace, and a { or [
        const blockStartRegex = /```[\w-]*\s*(?:\{|\[)/g;
        
        let match;
        // Find the LAST match to handle multiple blocks (though usually one A2UI per message)
        let lastMatch = null;
        while ((match = blockStartRegex.exec(text)) !== null) {
            lastMatch = match;
        }

        if (lastMatch) {
            const startIndex = lastMatch.index;
            const contentAfter = text.substring(startIndex);
            
            // Check if it's closed
            const closeRegex = /```/;
            // We need to match the close AFTER the start match we found
            // Since we extracted substring, we just look for ```
            // Note: contentAfter starts with ``` (the opening). We skip that.
            const contentBody = contentAfter.substring(lastMatch[0].length);
            const closeMatch = contentBody.match(closeRegex);

            if (!closeMatch) {
                // It is OPEN (incomplete). Hide it entirely and show loading.
                return {
                    displayContent: text.substring(0, startIndex).trim(),
                    showLoading: true
                };
            } else {
                // It is CLOSED. Check if it looks like A2UI.
                // We extract the full block content
                const fullBlock = contentAfter.substring(0, lastMatch[0].length + closeMatch.index + 3); // +3 for ```
                
                // Try to validate as A2UI
                if (looksLikeA2UI(fullBlock)) {
                     // It is A2UI. keep it hidden and show loading until fully handled by checkForA2UI later
                     return {
                        displayContent: text.substring(0, startIndex).trim(),
                        showLoading: true
                     };
                } else {
                    // It is just a code block. Show it.
                    return {
                        displayContent: text,
                        showLoading: false
                    };
                }
            }
        }
        
        return {
            displayContent: text,
            showLoading: false
        };
    }

    function looksLikeA2UI(blockText) {
        // blockText is ```...```
        try {
            // Extract content
            const contentMatch = blockText.match(/```[\w-]*\s*([\s\S]*?)\s*```/);
            if (contentMatch && contentMatch[1]) {
                const json = JSON.parse(contentMatch[1]);
                return json.rootId && Array.isArray(json.components);
            }
        } catch (e) {
            return false;
        }
        return false;
    }

    function appendMessage(role, text) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${role}`;
        
        const bubble = document.createElement('div');
        bubble.className = 'bubble';
        if (text) {
            bubble.innerHTML = role === 'system' ? marked.parse(text) : text.replace(/\n/g, '<br>');
        }
        
        msgDiv.appendChild(bubble);
        chatHistory.appendChild(msgDiv);
        scrollToBottom();

        return bubble;
    }

    function scrollToBottom() {
        const chatContainer = document.querySelector('.chat-container');
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    function checkForSkill(text) {
        const regex = /```skill-definition\s*([\s\S]*?)\s*```/;
        const match = text.match(regex);
        
        if (match && match[1]) {
            currentSkillContent = match[1].trim();
            downloadBtn.disabled = false;
            downloadBtn.style.borderColor = 'var(--primary)';
            downloadBtn.style.color = 'var(--primary)';
        }
    }

    function checkForA2UI(text, parentElement) {
        // Look for any code block. Capture strict content.
        // Regex explanation:
        // ```       : Match opening backticks
        // [\w-]*    : Match optional language tag (any word chars or dashes)
        // \s*       : Match whitespace (newline)
        // ([\s\S]*?): Capture the content (non-greedy)
        // \s*       : Match trailing whitespace
        // ```       : Match closing backticks
        const regex = /```[\w-]*\s*([\s\S]*?)\s*```/g;
        let match;
        let foundA2UI = false;
        
        // We iterate matches to find one that looks like A2UI
        while ((match = regex.exec(text)) !== null) {
            try {
                const potentialJson = match[1];
                // Attempt to parse. 
                // Note: If the content is not JSON (e.g. python code), this throws.
                const a2uiData = JSON.parse(potentialJson);
                
                // Validate A2UI structure: must have rootId and components
                if (a2uiData.rootId && Array.isArray(a2uiData.components)) {
                    foundA2UI = true;
                    
                    // Render the text WITHOUT this specific code block
                    const cleanedText = text.replace(match[0], '').trim();
                    parentElement.innerHTML = marked.parse(cleanedText);
                    
                    // Create Container for UI
                    const uiContainer = document.createElement('div');
                    uiContainer.className = 'a2ui-container';
                    
                    // Render into the container
                    renderA2UI(a2uiData, uiContainer);
                    
                    // Append to DOM
                    if (parentElement.parentElement) {
                        parentElement.parentElement.appendChild(uiContainer);
                    }
                    
                    // Only render the first valid A2UI block found
                    break; 
                }
            } catch (e) {
                // Not JSON, ignore
            }
        }
    }

    // A2UI Renderer
    function renderA2UI(data, container) {
        const componentMap = new Map();
        data.components.forEach(c => componentMap.set(c.id, c));
        
        if (!componentMap.has(data.rootId)) {
            console.error("Root ID not found in components");
            return;
        }

        const root = createComponent(componentMap.get(data.rootId), componentMap);
        container.appendChild(root);
        scrollToBottom();
    }

    function createComponent(comp, map) {
        if (!comp) return document.createElement('div');

        let el;
        
        switch (comp.type) {
            case 'Container':
                el = document.createElement('div');
                el.className = `a2ui-component a2ui-container-box ${comp.layout || 'column'}`;
                if (comp.children && Array.isArray(comp.children)) {
                    comp.children.forEach(childId => {
                        const childEl = createComponent(map.get(childId), map);
                        el.appendChild(childEl);
                    });
                }
                break;
                
            case 'Text':
                el = document.createElement('div');
                el.className = 'a2ui-component a2ui-text';
                el.textContent = comp.text || '';
                break;
                
            case 'Button':
                el = document.createElement('button');
                el.className = 'a2ui-component a2ui-btn';
                el.textContent = comp.text || 'Button';
                // Use action or text as the message payload
                const payload = comp.action || comp.text;
                el.onclick = () => handleA2UIAction(payload, el);
                break;
                
            case 'Image': // Basic support for Image if needed in future
                el = document.createElement('img');
                el.className = 'a2ui-component a2ui-image';
                el.src = comp.url || '';
                el.alt = comp.alt || '';
                break;

            default:
                // Fallback for unknown components
                el = document.createElement('div');
                el.className = 'a2ui-component a2ui-unknown';
                el.textContent = `[${comp.type}]`;
        }
        
        return el;
    }

    function handleA2UIAction(action, btnElement) {
        sendMessage(action);
        
        // Ephemeral: Dissolve the UI
        const uiContainer = btnElement.closest('.a2ui-container');
        if (uiContainer) {
            // Optional: Fade out effect
            uiContainer.style.opacity = '0.5';
            uiContainer.style.pointerEvents = 'none';
        }
    }
});
