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

    sendBtn.addEventListener('click', sendMessage);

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

    async function sendMessage() {
        const text = userInput.value.trim();
        if (!text) return;

        // Clear input
        userInput.value = '';
        userInput.style.height = 'auto';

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

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                
                const chunk = decoder.decode(value, { stream: true });
                fullResponse += chunk;
                
                // Update UI with rendered Markdown
                responseBubble.innerHTML = marked.parse(fullResponse);
                
                // Scroll to bottom
                const chatContainer = document.querySelector('.chat-container');
                chatContainer.scrollTop = chatContainer.scrollHeight;
            }

            // Final update and history push
            messageHistory.push({ role: "assistant", content: fullResponse });
            
            // Check for skill definition
            checkForSkill(fullResponse);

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

        // Scroll to bottom
        const chatContainer = document.querySelector('.chat-container');
        chatContainer.scrollTop = chatContainer.scrollHeight;

        return bubble;
    }

    function checkForSkill(text) {
        // Look for ```skill-definition ... ``` block
        const regex = /```skill-definition\s*([\s\S]*?)\s*```/;
        const match = text.match(regex);
        
        if (match && match[1]) {
            currentSkillContent = match[1].trim();
            downloadBtn.disabled = false;
            
            // Optional: Highlight that a skill is ready by styling the button
            downloadBtn.style.borderColor = 'var(--primary)';
            downloadBtn.style.color = 'var(--primary)';
        }
    }
});
