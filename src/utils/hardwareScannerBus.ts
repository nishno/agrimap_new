// Hardware USB & Bluetooth Scanner Event Bus & Driver Interceptor

export interface HardwareScanResult {
    code: string;
    raw: string;
    asciiFallback?: string;
    source: string;
    timestamp: number;
    parsedId?: string;
    parsedPayload?: any;
}

// Convert physical KeyboardEvent.code + shiftKey into standard US QWERTY ASCII character.
// Critical when a USB/Bluetooth HID barcode/QR scanner fires while OS keyboard is switched to Georgian (KA) or Russian (RU).
const mapKeyCodeToAscii = (code: string, shiftKey: boolean): string | null => {
    if (!code) return null;
    if (code.startsWith('Key') && code.length === 4) {
        const ch = code.charAt(3);
        return shiftKey ? ch.toUpperCase() : ch.toLowerCase();
    }
    if (code.startsWith('Digit') && code.length === 6) {
        const d = code.charAt(5);
        const shiftedDigits: Record<string, string> = {
            '0': ')', '1': '!', '2': '@', '3': '#', '4': '$',
            '5': '%', '6': '^', '7': '&', '8': '*', '9': '('
        };
        return shiftKey ? (shiftedDigits[d] || d) : d;
    }
    if (code.startsWith('Numpad') && code.length === 7 && /\d/.test(code.charAt(6))) {
        return code.charAt(6);
    }
    const punctuation: Record<string, [string, string]> = {
        Minus: ['-', '_'],
        Equal: ['=', '+'],
        BracketLeft: ['[', '{'],
        BracketRight: [']', '}'],
        Backslash: ['\\', '|'],
        Semicolon: [';', ':'],
        Quote: ["'", '"'],
        Comma: [',', '<'],
        Period: ['.', '>'],
        Slash: ['/', '?'],
        Space: [' ', ' '],
        NumpadSubtract: ['-', '-'],
        NumpadAdd: ['+', '+'],
        NumpadDecimal: ['.', '.'],
        NumpadDivide: ['/', '/'],
        NumpadMultiply: ['*', '*'],
    };
    const pair = punctuation[code];
    if (pair) return shiftKey ? pair[1] : pair[0];
    return null;
};

const looksLikeMislaidAsciiBarcode = (raw: string, ascii: string): boolean => {
    if (!raw || !ascii || raw === ascii) return false;
    // Detect Georgian / Cyrillic characters produced by a physical HID scanner scanning an ASCII QR/barcode
    const hasNonLatin = /[\u10A0-\u10FF\u0400-\u04FF]/.test(raw);
    if (!hasNonLatin) return false;
    const asciiTrim = ascii.trim();
    if (
        (asciiTrim.startsWith('{') && asciiTrim.endsWith('}')) ||
        asciiTrim.startsWith('http://') ||
        asciiTrim.startsWith('https://') ||
        /^(BOX|CRATE|EMP|BC|ID|QR|PRE_BIND|AGRI|WORKER|PICKER|SKU|MAT|DOC)[-_:\s]/i.test(asciiTrim) ||
        /^[A-Za-z0-9._:/{}"'[\],\-+=?&%]+$/.test(asciiTrim)
    ) {
        return true;
    }
    return false;
};

// POS Barcode Scanner Audio Confirmation Beep
export const playScannerBeep = (pitch: 'success' | 'warning' | 'error' = 'success') => {
    try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.connect(gain);
        gain.connect(ctx.destination);

        if (pitch === 'success') {
            // Crisp, pleasant double-chirp typical of Honeywell / Zebra POS scanners
            osc.type = 'sine';
            osc.frequency.setValueAtTime(2000, ctx.currentTime);
            osc.frequency.setValueAtTime(2500, ctx.currentTime + 0.04);
            gain.gain.setValueAtTime(0.2, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.12);
        } else if (pitch === 'warning') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(1100, ctx.currentTime);
            gain.gain.setValueAtTime(0.2, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.2);
        } else {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(450, ctx.currentTime);
            gain.gain.setValueAtTime(0.25, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.3);
        }
    } catch (e) {
        // AudioContext may be blocked before first user gesture
    }
};

// Parse QR/Barcode raw string (handles JSON, URLs, Key-Value, and pure serials)
export const parseBarcodePayload = (raw: string): { cleanCode: string; parsedId?: string; parsedPayload?: any } => {
    if (!raw) return { cleanCode: '' };
    const trimmed = raw.trim();

    // 1. JSON Payload Check (e.g. {"id":"EMP-102","name":"John"})
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
            const parsed = JSON.parse(trimmed);
            const extractedId = parsed.id || parsed.workerId || parsed.employeeId || parsed.pickerId || parsed.barcode || parsed.serialNumber || parsed.code || parsed.crateCode || parsed.uniqueCode;
            if (extractedId) {
                return {
                    cleanCode: String(extractedId).trim(),
                    parsedId: String(extractedId).trim(),
                    parsedPayload: parsed,
                };
            }
            return {
                cleanCode: trimmed,
                parsedPayload: parsed,
            };
        } catch (e) {
            // Not JSON
        }
    }

    // 2. URL Check with Query Params (e.g. https://...?workerId=EMP-102)
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        try {
            const url = new URL(trimmed);
            const paramId = url.searchParams.get('workerId') || 
                            url.searchParams.get('id') || 
                            url.searchParams.get('code') || 
                            url.searchParams.get('barcode');
            if (paramId) {
                return {
                    cleanCode: paramId.trim(),
                    parsedId: paramId.trim(),
                    parsedPayload: { url: trimmed },
                };
            }
        } catch (e) {}
    }

    // 3. Prefix stripping (e.g. WORKER ID: 16, ID: 16, PRE_BIND_EMP-101, etc.)
    let clean = trimmed;
    const prefixes = [
        'WORKER ID:', 'WORKER ID ', 'WORKER ID-', 'WORKER ID',
        'WORKER:', 'WORKER ', 'WORKER-',
        'ID:', 'ID ', 'ID-',
        'BC:', 'BC ', 'BC-',
        'EMP:', 'EMP ', 'EMP-',
        'QR:', 'QR ', 'QR-',
        'PRE_BIND_'
    ];
    let changed = true;
    while (changed) {
        changed = false;
        for (const prefix of prefixes) {
            if (clean.toUpperCase().startsWith(prefix.toUpperCase())) {
                clean = clean.substring(prefix.length).trim();
                changed = true;
                break;
            }
        }
    }

    return {
        cleanCode: clean,
        parsedId: clean,
    };
};

// Retrieve active adopted scanner from storage
export const getActiveAdoptedScanner = () => {
    try {
        const hwStr = localStorage.getItem('hardware_devices');
        const selectedId = localStorage.getItem('agrimap_selected_scanner');
        if (hwStr) {
            const devices = JSON.parse(hwStr);
            const scanners = devices.filter((d: any) => d.type === 'scanner');
            if (scanners.length > 0) {
                const active = scanners.find((s: any) => s.id === selectedId) || scanners[0];
                return active;
            }
        }
    } catch (e) {}
    return null;
};

// Global Dispatcher for Hardware Scanners
export const dispatchHardwareScan = (rawCode: string, sourceName?: string, asciiFallback?: string) => {
    if (!rawCode || typeof rawCode !== 'string') return;
    const preferredRaw = asciiFallback && looksLikeMislaidAsciiBarcode(rawCode, asciiFallback)
        ? asciiFallback.trim()
        : rawCode.trim();
    const { cleanCode, parsedId, parsedPayload } = parseBarcodePayload(preferredRaw);
    const activeScanner = getActiveAdoptedScanner();
    const source = sourceName || activeScanner?.name || 'USB HID Scanner';

    const result: HardwareScanResult = {
        code: cleanCode,
        raw: preferredRaw,
        asciiFallback: asciiFallback && asciiFallback.trim() !== preferredRaw ? asciiFallback.trim() : undefined,
        source,
        timestamp: Date.now(),
        parsedId,
        parsedPayload,
    };

    // Store in localStorage for audit & active access
    try {
        localStorage.setItem('agrimap_last_scanner_code', cleanCode);
        localStorage.setItem('agrimap_last_scan_time', String(Date.now()));
        localStorage.setItem('agrimap_last_scan_source', source);
    } catch (e) {}

    playScannerBeep('success');

    // Dispatch Custom Event
    const evt = new CustomEvent('agrimap:hardware_scan', { detail: result });
    window.dispatchEvent(evt);

    return result;
};

// Safely reset React-controlled input element value after hijacked wedge scan
const restoreInputValue = (el: HTMLInputElement | HTMLTextAreaElement, prevVal: string) => {
    try {
        const proto = el.tagName === 'TEXTAREA'
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) {
            setter.call(el, prevVal);
        } else {
            el.value = prevVal;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
    } catch {
        el.value = prevVal;
    }
};

// Global Keyboard Wedge Listener for USB & Bluetooth Scanners
let isGlobalListenerInitialized = false;

export const initGlobalHardwareScannerListener = () => {
    if (typeof window === 'undefined' || isGlobalListenerInitialized) return;
    isGlobalListenerInitialized = true;

    let buffer = '';
    let asciiBuffer = '';
    let lastKeyTime = 0;
    let keyIntervals: number[] = [];
    let endOfScanTimer: ReturnType<typeof setTimeout> | null = null;
    let activeInputTarget: HTMLInputElement | HTMLTextAreaElement | null = null;
    let inputPreScanValue = '';

    const resetBuffers = () => {
        if (endOfScanTimer) {
            clearTimeout(endOfScanTimer);
            endOfScanTimer = null;
        }
        buffer = '';
        asciiBuffer = '';
        keyIntervals = [];
        activeInputTarget = null;
        inputPreScanValue = '';
    };

    const finalizeAndDispatch = (_reason: string) => {
        if (endOfScanTimer) {
            clearTimeout(endOfScanTimer);
            endOfScanTimer = null;
        }

        const scannedText = buffer.trim();
        const scannedAscii = asciiBuffer.trim();
        const targetToRestore = activeInputTarget;
        const prevValue = inputPreScanValue;

        buffer = '';
        asciiBuffer = '';
        keyIntervals = [];
        activeInputTarget = null;
        inputPreScanValue = '';

        if (scannedText && scannedText.length >= 1) {
            // If the barcode gun typed directly into an input field, restore pre-scan value cleanly so React reconciles
            if (targetToRestore && targetToRestore.value && targetToRestore.value.includes(scannedText)) {
                restoreInputValue(targetToRestore, prevValue);
            }

            dispatchHardwareScan(scannedText, undefined, scannedAscii || undefined);
        }
    };

    window.addEventListener('keydown', (e: KeyboardEvent) => {
        // Ignore modifier-only keys (Shift, Control, Alt, Meta, CapsLock) so Shift inside uppercase/JSON QR codes doesn't break bursts
        if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta' || e.key === 'CapsLock') {
            return;
        }

        const now = performance.now();
        const interval = lastKeyTime > 0 ? (now - lastKeyTime) : 0;
        lastKeyTime = now;

        // Allow up to 350ms gap (Bluetooth HID scanners often send packets in chunks every 60-200ms)
        if (interval > 350 && buffer.length > 0) {
            resetBuffers();
        }

        // Enter or Tab typically terminates a barcode/QR scan from physical USB/Bluetooth wedge scanners
        if (e.key === 'Enter' || e.key === 'Tab' || e.keyCode === 13 || e.keyCode === 9) {
            if (buffer.length >= 2) {
                const avgInterval = keyIntervals.length > 0
                    ? keyIntervals.reduce((a, b) => a + b, 0) / keyIntervals.length
                    : 0;
                const insideInput = isInsideInteractiveInput(e.target);
                const isExplicitScanInput = (e.target as HTMLElement | null)?.dataset?.scannerInput === 'true';

                // Physical scanners type rapidly (< 110ms avg per char). Inside regular inputs require rapid burst;
                // outside inputs or inside dedicated scanner inputs allow slightly wider interval.
                const isHardwareBurst = isExplicitScanInput
                    ? true
                    : insideInput
                        ? (buffer.length >= 3 && avgInterval > 0 && avgInterval < 95)
                        : (avgInterval < 150 || buffer.length >= 3);

                if (isHardwareBurst) {
                    e.preventDefault();
                    e.stopPropagation();
                    finalizeAndDispatch('enter_key');
                    return;
                }
            }

            resetBuffers();
            return;
        }

        // Only single printable characters (including Georgian Unicode, symbols, etc.)
        if (e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
            if (buffer.length === 0 && isInsideInteractiveInput(e.target)) {
                activeInputTarget = e.target as HTMLInputElement | HTMLTextAreaElement;
                inputPreScanValue = activeInputTarget.value || '';
            }

            buffer += e.key;
            const asciiChar = mapKeyCodeToAscii(e.code, e.shiftKey);
            asciiBuffer += asciiChar !== null ? asciiChar : e.key;

            if (interval > 0 && interval < 350) {
                keyIntervals.push(interval);
            }

            // Cap buffer generously for large JSON QR payloads
            if (buffer.length > 8192) {
                buffer = buffer.slice(-4096);
                asciiBuffer = asciiBuffer.slice(-4096);
            }

            // Burst Inactivity Finalizer (for USB/BT scanners configured WITHOUT an Enter/CR suffix)
            // Wait 200ms after the last rapid keystroke so Bluetooth chunked QR payloads aren't sliced mid-stream!
            if (endOfScanTimer) {
                clearTimeout(endOfScanTimer);
                endOfScanTimer = null;
            }

            const currentAvg = keyIntervals.length >= 2
                ? keyIntervals.reduce((a, b) => a + b, 0) / keyIntervals.length
                : 999;

            const insideInput = isInsideInteractiveInput(e.target);
            // Outside inputs: >= 4 rapid chars; inside inputs: >= 5 very rapid chars (< 55ms avg)
            const qualifiesNoEnterBurst = insideInput
                ? (buffer.length >= 5 && currentAvg < 55)
                : (buffer.length >= 4 && currentAvg < 85);

            if (qualifiesNoEnterBurst) {
                endOfScanTimer = setTimeout(() => {
                    finalizeAndDispatch('inactivity_burst_timeout');
                }, 200);
            }
        }
    }, true); // Capture phase intercepts physical wedge input before accidental form submission
};

const isInsideInteractiveInput = (target: EventTarget | null): boolean => {
    if (!target) return false;
    const el = target as HTMLElement;
    const tagName = el.tagName?.toUpperCase();
    if (tagName === 'TEXTAREA' || tagName === 'SELECT') return true;
    if (tagName === 'INPUT') {
        const inputType = (el as HTMLInputElement).type?.toLowerCase();
        return inputType === 'text' || inputType === 'search' || inputType === 'number' || inputType === 'email' || inputType === 'password';
    }
    return el.isContentEditable || false;
};
