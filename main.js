class ArduinoKeymapper {
    constructor() {
        this.port = null;
        this.reader = null;
        this.writer = null;
        this.connected = false;
        this.currentKey = null;
        this.logEntries = [];
        this.readLoopActive = false;
        this.keyReceived = false;
        this.pendingLogs = [];
        this.isProcessingLog = false;
        this.buffer = '';
        this.disconnectCheckInterval = null;
        this.isConnecting = false; // Prevent multiple connection attempts
        
        // DOM Elements
        this.statusDot = document.getElementById('statusDot');
        this.statusText = document.getElementById('statusText');
        this.connectBtn = document.getElementById('connectBtn');
        this.applyBtn = document.getElementById('applyBtn');
        this.resetBtn = document.getElementById('resetBtn');
        this.keyInput = document.getElementById('keySelect');
        this.logContainer = document.getElementById('logContainer');
        this.clearLogBtn = document.getElementById('clearLogBtn');
        
        // Keypress indicator elements
        this.keypressSquare = document.getElementById('keypressSquare');
        this.keypressDisplay = document.getElementById('keypressDisplay');
        
        // Initialize
        this.initEventListeners();
        this.checkSerialSupport();
        
        // Show loading state
        this.keyInput.placeholder = 'Waiting for device...';
        this.keyInput.value = '';
        this.keyInput.disabled = true;
        this.applyBtn.disabled = true;
        this.resetBtn.disabled = true;
    }
    
    checkSerialSupport() {
        if (!('serial' in navigator)) {
            this.addLog('Web Serial is not supported in this browser. Please use Chrome or Edge.', 'error');
            this.connectBtn.disabled = true;
            return false;
        }
        this.addLog('Web Serial supported! Ready to connect.', 'success');
        return true;
    }
    
    initEventListeners() {
        this.connectBtn.addEventListener('click', () => {
            if (this.connected) {
                this.disconnect();
            } else {
                this.connect();
            }
        });
        
        this.applyBtn.addEventListener('click', () => {
            this.applyKeyMapping();
        });
        
        this.keyInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.applyKeyMapping();
            }
        });
        
        document.querySelectorAll('.preset-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const key = btn.dataset.key;
                this.keyInput.value = key;
                this.applyKeyMapping();
            });
        });
        
        this.clearLogBtn.addEventListener('click', () => {
            this.logContainer.innerHTML = '';
            this.logEntries = [];
            this.addLog('Log cleared', 'system');
        });
        
        if (this.resetBtn) {
            this.resetBtn.addEventListener('click', () => {
                this.resetToDefault();
            });
        }
    }
    
    updateKeyPress(key) {
        this.keypressSquare.className = 'keypress-square pressed';
        this.keypressDisplay.textContent = key.toUpperCase();
    }
    
    updateKeyRelease() {
        this.keypressSquare.className = 'keypress-square';
        if (this.currentKey) {
            this.keypressDisplay.textContent = this.currentKey.toUpperCase();
        }
    }
    
    processSerialData(data) {
        this.buffer += data;
        let lines = this.buffer.split('\n');
        this.buffer = lines.pop() || '';
        
        for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine) continue;
            
            if (trimmedLine.startsWith('PRESS:')) {
                const key = trimmedLine.substring(6);
                this.updateKeyPress(key);
                this.addLog(`🔴 Key pressed: "${key}"`, 'keypress');
            } 
            else if (trimmedLine === 'RELEASE') {
                this.updateKeyRelease();
                this.addLog(`🟢 Key released`, 'keyrelease');
            }
            else if (trimmedLine.startsWith('OK:')) {
                const key = trimmedLine.substring(3);
                if (key === 'RESET') {
                    this.currentKey = 'g';
                    this.keyInput.value = 'g';
                    this.keyReceived = true;
                    this.keyInput.disabled = false;
                    this.applyBtn.disabled = false;
                    this.resetBtn.disabled = false;
                    this.keyInput.placeholder = 'Enter a key';
                    this.keypressDisplay.textContent = 'g';
                    this.addLog('✓ Reset to default key: "g"', 'success');
                } else {
                    this.currentKey = key;
                    this.keyInput.value = key;
                    this.keyReceived = true;
                    this.keyInput.disabled = false;
                    this.applyBtn.disabled = false;
                    this.resetBtn.disabled = false;
                    this.keyInput.placeholder = 'Enter a key';
                    this.keypressDisplay.textContent = key;
                    this.addLog(`✓ Device confirmed: key set to "${key}"`, 'success');
                }
            } 
            else if (trimmedLine.startsWith('KEY:')) {
                const key = trimmedLine.substring(4);
                this.currentKey = key;
                this.keyInput.value = key;
                this.keyReceived = true;
                this.keyInput.disabled = false;
                this.applyBtn.disabled = false;
                this.resetBtn.disabled = false;
                this.keyInput.placeholder = 'Enter a key';
                this.keypressDisplay.textContent = key;
                this.addLog(`✓ Device is configured for key: "${key}" (saved in EEPROM)`, 'success');
            } 
            else if (trimmedLine === 'PONG') {
                this.addLog('✓ Device is responding', 'success');
            } 
            else if (trimmedLine === 'READY') {
                this.addLog('✓ Device is ready', 'success');
            } 
            else if (trimmedLine) {
                this.addLog(`Device: ${trimmedLine}`, 'system');
            }
        }
    }
    
    startDisconnectCheck() {
        if (this.disconnectCheckInterval) {
            clearInterval(this.disconnectCheckInterval);
            this.disconnectCheckInterval = null;
        }
        
        this.disconnectCheckInterval = setInterval(() => {
            if (this.connected && this.port) {
                try {
                    if (this.port.readable === null) {
                        this.handleUnexpectedDisconnect();
                    }
                } catch (e) {
                    this.handleUnexpectedDisconnect();
                }
            }
        }, 2000);
    }
    
    handleUnexpectedDisconnect() {
        if (!this.connected) return;
        
        this.addLog('⚠️ Device was disconnected unexpectedly!', 'error');
        this.cleanupPort();
        
        this.connected = false;
        this.keyReceived = false;
        this.currentKey = null;
        this.buffer = '';
        
        this.keyInput.value = '';
        this.keyInput.placeholder = 'Waiting for device...';
        this.keyInput.disabled = true;
        this.applyBtn.disabled = true;
        this.resetBtn.disabled = true;
        this.keypressDisplay.textContent = '—';
        this.keypressSquare.className = 'keypress-square';
        this.updateUI();
        this.addLog('Disconnected. Please reconnect.', 'system');
    }
    
    // NEW: Clean up port properly
    cleanupPort() {
        this.readLoopActive = false;
        
        // Cancel reader
        if (this.reader) {
            try {
                this.reader.cancel();
            } catch (e) {
                console.log('Reader cancel error:', e);
            }
            this.reader = null;
        }
        
        // Clear interval
        if (this.disconnectCheckInterval) {
            clearInterval(this.disconnectCheckInterval);
            this.disconnectCheckInterval = null;
        }
        
        // Close port
        if (this.port) {
            try {
                // Force close the port
                this.port.close();
            } catch (e) {
                console.log('Port close error:', e);
            }
            this.port = null;
        }
        
        this.writer = null;
        this.isConnecting = false;
    }
    
    queueLog(message, type = 'info') {
        this.pendingLogs.push({ message, type });
        this.processLogQueue();
    }
    
    processLogQueue() {
        if (this.isProcessingLog || this.pendingLogs.length === 0) return;
        
        this.isProcessingLog = true;
        
        requestAnimationFrame(() => {
            const log = this.pendingLogs.shift();
            if (log) {
                this.addLogDirect(log.message, log.type);
            }
            this.isProcessingLog = false;
            
            if (this.pendingLogs.length > 0) {
                this.processLogQueue();
            }
        });
    }
    
    addLogDirect(message, type = 'info') {
        const timestamp = new Date().toLocaleTimeString();
        const entry = { message, type, timestamp };
        this.logEntries.push(entry);
        
        const logDiv = document.createElement('div');
        logDiv.className = `log-entry ${type}`;
        logDiv.innerHTML = `<span class="timestamp">[${timestamp}]</span> ${message}`;
        
        this.logContainer.appendChild(logDiv);
        this.logContainer.scrollTop = this.logContainer.scrollHeight;
    }
    
    addLog(message, type = 'info') {
        this.queueLog(message, type);
    }
    
    async connect() {
        // Prevent multiple connection attempts
        if (this.isConnecting) {
            this.addLog('Connection already in progress...', 'info');
            return;
        }
        
        // If already connected, disconnect first
        if (this.connected) {
            await this.disconnect();
            // Wait a bit for cleanup
            await this.delay(500);
        }
        
        this.isConnecting = true;
        
        try {
            this.addLog('Attempting to connect to Arduino Leonardo...', 'info');
            
            // Clean up any existing port
            this.cleanupPort();
            
            this.buffer = '';
            this.keyReceived = false;
            this.keyInput.placeholder = 'Waiting for device...';
            this.keyInput.value = '';
            this.keyInput.disabled = true;
            this.applyBtn.disabled = true;
            this.resetBtn.disabled = true;
            this.keypressDisplay.textContent = '—';
            this.keypressSquare.className = 'keypress-square';
            
            // Request port
            this.port = await navigator.serial.requestPort({
                filters: [
                    { usbVendorId: 0x2341 }
                ]
            });
            
            this.addLog(`Port selected`, 'info');
            
            // Open port with specific options
            await this.port.open({ 
                baudRate: 9600,
                dataBits: 8,
                stopBits: 1,
                parity: 'none'
            });
            
            this.connected = true;
            this.isConnecting = false;
            this.updateUI();
            this.addLog('Connected to Arduino Leonardo!', 'success');
            
            // Start disconnect checking
            this.startDisconnectCheck();
            
            // Setup reading
            this.startReading();
            
            // Request current key from device
            await this.delay(500);
            await this.sendCommand('GETKEY');
            
            let waitCount = 0;
            while (!this.keyReceived && waitCount < 50) {
                await this.delay(100);
                waitCount++;
            }
            
            if (!this.keyReceived) {
                this.addLog('Warning: Did not receive key from device. Using default.', 'error');
                this.currentKey = 'g';
                this.keyInput.value = 'g';
                this.keyInput.disabled = false;
                this.applyBtn.disabled = false;
                this.resetBtn.disabled = false;
                this.keypressDisplay.textContent = 'g';
            }
            
        } catch (error) {
            this.isConnecting = false;
            this.addLog(`Connection error: ${error.message}`, 'error');
            console.error('Connection error:', error);
            
            // Clean up on error
            this.cleanupPort();
            this.connected = false;
            this.updateUI();
        }
    }
    
    async startReading() {
        if (this.reader) {
            this.readLoopActive = false;
            try {
                this.reader.cancel();
            } catch (e) {}
            this.reader = null;
        }
        
        this.readLoopActive = true;
        
        try {
            this.reader = this.port.readable.getReader();
            
            while (this.readLoopActive && this.connected) {
                try {
                    const { value, done } = await this.reader.read();
                    
                    if (done) {
                        this.addLog('Device disconnected (read stream ended)', 'system');
                        this.handleUnexpectedDisconnect();
                        break;
                    }
                    
                    if (value) {
                        const decoder = new TextDecoder();
                        const text = decoder.decode(value);
                        this.processSerialData(text);
                    }
                } catch (error) {
                    if (this.connected) {
                        this.addLog(`Read error: ${error.message}`, 'error');
                        this.handleUnexpectedDisconnect();
                    }
                    break;
                }
            }
        } catch (error) {
            if (this.connected) {
                this.addLog(`Reading error: ${error.message}`, 'error');
                this.handleUnexpectedDisconnect();
            }
        }
    }
    
    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
    
    async disconnect() {
        this.addLog('Disconnecting from device...', 'info');
        
        // Stop the read loop
        this.readLoopActive = false;
        
        // Cancel reader
        if (this.reader) {
            try {
                await this.reader.cancel();
            } catch (e) {
                console.log('Reader cancel error:', e);
            }
            this.reader = null;
        }
        
        // Clear interval
        if (this.disconnectCheckInterval) {
            clearInterval(this.disconnectCheckInterval);
            this.disconnectCheckInterval = null;
        }
        
        // Close port
        if (this.port) {
            try {
                await this.port.close();
            } catch (e) {
                console.log('Port close error:', e);
            }
            this.port = null;
        }
        
        this.connected = false;
        this.port = null;
        this.keyReceived = false;
        this.currentKey = null;
        this.buffer = '';
        this.writer = null;
        this.isConnecting = false;
        
        this.keyInput.value = '';
        this.keyInput.placeholder = 'Waiting for device...';
        this.keyInput.disabled = true;
        this.applyBtn.disabled = true;
        this.resetBtn.disabled = true;
        this.keypressDisplay.textContent = '—';
        this.keypressSquare.className = 'keypress-square';
        
        this.updateUI();
        this.addLog('Disconnected from device', 'system');
    }
    
    updateUI() {
        if (this.connected) {
            this.statusDot.className = 'dot connected';
            this.statusText.textContent = 'Connected';
            this.connectBtn.textContent = 'Disconnect';
            this.connectBtn.className = 'btn btn-danger';
        } else {
            this.statusDot.className = 'dot disconnected';
            this.statusText.textContent = 'Disconnected';
            this.connectBtn.textContent = 'Connect Device';
            this.connectBtn.className = 'btn btn-primary';
        }
    }
    
    async applyKeyMapping() {
        const key = this.keyInput.value.trim();
        
        if (!key) {
            this.addLog('Please enter a key to map.', 'error');
            return;
        }
        
        if (key.length !== 1) {
            this.addLog('Please enter a single character.', 'error');
            return;
        }
        
        if (!this.connected) {
            this.addLog('Device not connected. Please connect first.', 'error');
            return;
        }
        
        this.keyInput.disabled = true;
        this.applyBtn.disabled = true;
        this.resetBtn.disabled = true;
        
        this.currentKey = key;
        this.keypressDisplay.textContent = key.toUpperCase();
        this.addLog(`Applying key mapping: "${key}" (will be saved to EEPROM)`, 'info');
        
        await this.sendCommand(`KEY:${key}`);
        
        this.keyInput.disabled = false;
        this.applyBtn.disabled = false;
        this.resetBtn.disabled = false;
    }
    
    async resetToDefault() {
        if (!this.connected || !this.port) {
            this.addLog('Device not connected. Please connect first.', 'error');
            return;
        }
        
        this.keyInput.disabled = true;
        this.applyBtn.disabled = true;
        this.resetBtn.disabled = true;
        
        this.addLog('Resetting to default key: "g"', 'info');
        await this.sendCommand('RESET');
        
        this.keyInput.disabled = false;
        this.applyBtn.disabled = false;
        this.resetBtn.disabled = false;
    }
    
    async sendCommand(command) {
        if (!this.connected || !this.port) {
            this.addLog('Device not connected. Please connect first.', 'error');
            return;
        }
        
        try {
            const cmd = command + '\n';
            const encoder = new TextEncoder();
            const data = encoder.encode(cmd);
            
            if (!this.port.writable) {
                this.addLog('Port is not writable', 'error');
                return;
            }
            
            this.writer = this.port.writable.getWriter();
            await this.writer.write(data);
            this.writer.releaseLock();
            
            this.addLog(`Sent: ${command}`, 'info');
            
        } catch (error) {
            this.addLog(`Failed to send: ${error.message}`, 'error');
            if (this.connected) {
                this.handleUnexpectedDisconnect();
            }
            console.error('Send error:', error);
        }
    }
}

// Initialize the keymapper when the page loads
document.addEventListener('DOMContentLoaded', () => {
    const keymapper = new ArduinoKeymapper();
    window.keymapper = keymapper;
});