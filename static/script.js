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
                
                // We render text as it comes, but we also scan for code blocks at the end
                // Simply rendering marked.parse(fullResponse) is usually safe for partials
                responseBubble.innerHTML = marked.parse(fullResponse);
                
                scrollToBottom();
            }

            // Final update and history push
            messageHistory.push({ role: "assistant", content: fullResponse });
            
            // Post-processing: Check for special blocks
            checkForSkill(fullResponse);
            checkForA2UI(fullResponse, responseBubble);

        } catch (error) {
            console.error('Error:', error);
            responseBubble.textContent = "Sorry, something went wrong. Please try again.";
        }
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
        // Look for ```a2ui ... ``` block
        const regex = /```a2ui\s*([\s\S]*?)\s*```/;
        const match = text.match(regex);
        
        if (match && match[1]) {
            try {
                const a2uiData = JSON.parse(match[1]);
                renderA2UI(a2uiData, parentElement);
                
                // Optional: Hide the raw JSON block for cleaner UI
                // We re-render the text content WITHOUT the JSON block
                const cleanedText = text.replace(match[0], '').trim();
                parentElement.innerHTML = marked.parse(cleanedText);
                
                // Append the rendered UI container
                const uiContainer = document.createElement('div');
                uiContainer.className = 'a2ui-container';
                renderA2UI(a2uiData, uiContainer);
                parentElement.parentElement.appendChild(uiContainer); 
                
            } catch (e) {
                console.error("Failed to parse A2UI JSON", e);
            }
        }
    }

    // A2UI Renderer
    function renderA2UI(data, container) {
        const componentMap = new Map();
        data.components.forEach(c => componentMap.set(c.id, c));
        
        if (!componentMap.has(data.rootId)) return;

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
                if (comp.children) {
                    comp.children.forEach(childId => {
                        const childEl = createComponent(map.get(childId), map);
                        el.appendChild(childEl);
                    });
                }
                break;
                
            case 'Text':
                el = document.createElement('div');
                el.className = 'a2ui-component a2ui-text';
                el.textContent = comp.text;
                break;
                
            case 'Button':
                el = document.createElement('button');
                el.className = 'a2ui-component a2ui-btn';
                el.textContent = comp.text;
                el.onclick = () => handleA2UIAction(comp.action, el);
                break;
                
            default:
                el = document.createElement('div');
                el.textContent = `Unknown component: ${comp.type}`;
        }
        
        return el;
    }

    function handleA2UIAction(action, btnElement) {
        // Send the action as a user message
        sendMessage(action);
        
        // Ephemeral Logic: Disable buttons in the same container to prevent double-submit
        // Or simply remove the UI. For now, let's disable the clicked button.
        // User requested ephemeral: "User answers... delete UI"
        
        // Find the top-level A2UI container and remove it
        const uiContainer = btnElement.closest('.a2ui-container');
        if (uiContainer) {
            uiContainer.remove();
        }
    }
});
