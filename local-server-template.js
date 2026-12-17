/**
 * Agrimap Private Local Server Node Template
 * 
 * This is a lightweight Node.js + Express server that runs on a local computer
 * on the plantation's WiFi network. It acts as an offline backup sink,
 * receiving synchronized weighings and saving them directly to JSON files
 * or local storage, avoiding browser sandboxing limits.
 * It also provides an automated AI Proxy Gateway for Gemini API calls.
 * 
 * To run this server:
 * 1. Install Node.js (https://nodejs.org)
 * 2. In a terminal, run:
 *    npm install express cors body-parser
 * 3. Set your optional GEMINI_API_KEY environment variable (or let client provide it)
 * 4. Save this file as `server.js` and start it with:
 *    node server.js
 */

const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const DEFAULT_PORT = 3000;

// Enable CORS and parsing of JSON payloads
app.use(cors());
app.use(bodyParser.json({ limit: '60mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '60mb' }));

// 1. Connection Ping and Folder Test endpoint
app.get('/api/sync/test', (req, res) => {
    const dataFolder = req.query.folder || '';
    console.log(`🔌 Ping received. Data folder requested: "${dataFolder}"`);

    if (dataFolder) {
        try {
            // Check if folder exists or create it
            const resolvedPath = path.resolve(dataFolder);
            if (!fs.existsSync(resolvedPath)) {
                fs.mkdirSync(resolvedPath, { recursive: true });
                console.log(`📁 Created backup directory: ${resolvedPath}`);
            }
            return res.json({ 
                status: 'ok', 
                message: 'Local server is active and backup folder verified!',
                resolvedPath
            });
        } catch (err) {
            console.error(`❌ Folder verification failed for "${dataFolder}":`, err.message);
            return res.status(400).json({ 
                status: 'error', 
                message: `Failed to verify/create directory: ${err.message}` 
            });
        }
    }

    res.json({ status: 'ok', message: 'Local server node is active and reachable.' });
});

// 2. Synchronization and Mirror Duplicate-Write endpoint
app.post('/api/sync', (req, res) => {
    const { path: dbPath, type, data, deviceId, dataFolder, timestamp } = req.body;
    
    if (!dbPath) {
        return res.status(400).json({ error: 'Missing sync path parameters' });
    }

    console.log(`📥 Sync received: [${type.toUpperCase()}] for "${dbPath}" from Device: ${deviceId}`);

    // Determine saving location: fallback to local './agrimap_backup' if none specified
    const storageDir = dataFolder ? path.resolve(dataFolder) : path.join(__dirname, 'agrimap_backup');
    
    try {
        if (!fs.existsSync(storageDir)) {
            fs.mkdirSync(storageDir, { recursive: true });
        }

        // Sanitize path to form a valid filename e.g. "harvestEntries_hent-1234.json"
        const safeFileName = dbPath.replace(/\//g, '_') + '.json';
        const fileFullPath = path.join(storageDir, safeFileName);

        if (type === 'delete') {
            if (fs.existsSync(fileFullPath)) {
                fs.unlinkSync(fileFullPath);
                console.log(`🗑️ Deleted local file: ${fileFullPath}`);
            }
        } else {
            // Write payload with timestamp and device meta information
            const payload = {
                synced_at_local: new Date().toISOString(),
                client_timestamp: timestamp,
                device_id: deviceId,
                collection_path: dbPath,
                operation: type,
                payload: data
            };

            fs.writeFileSync(fileFullPath, JSON.stringify(payload, null, 2), 'utf8');
            console.log(`💾 Saved local mirror file: ${fileFullPath}`);
        }

        res.json({ status: 'success', savedPath: fileFullPath });
    } catch (err) {
        console.error(`❌ Sync Operation failed for "${dbPath}":`, err.message);
        res.status(500).json({ error: `Disk writing failed: ${err.message}` });
    }
});

// 2b. Offline Local AI Knowledge Repository (God AI Sync for LAN tablets)
const localGodAiStore = {
    version: 'GodAI_Local_Node_v2.0',
    lastSync: new Date().toISOString(),
    records: []
};

app.get('/api/god-ai/knowledge', (req, res) => {
    res.json({
        status: 'ok',
        service: 'Offline Local AI - Farm Knowledge Node',
        knowledge: localGodAiStore
    });
});

app.post('/api/god-ai/sync', (req, res) => {
    const { record } = req.body || {};
    if (record) {
        localGodAiStore.records.unshift(record);
        localGodAiStore.records = localGodAiStore.records.slice(0, 500);
        localGodAiStore.lastSync = new Date().toISOString();
        console.log(`🧠 [Offline Local AI] Saved module event from LAN tablet: [${record.module}]`);
    }
    res.json({ status: 'success', synced: true, totalRecords: localGodAiStore.records.length });
});

function cleanApiKey(input) {
    if (!input || typeof input !== 'string') return '';
    let k = input.trim();
    k = k.replace(/^["'`]+|["'`]+$/g, '').trim();
    k = k.replace(/^(?:GEMINI_API_KEY|VITE_GEMINI_API_KEY|API_KEY|KEY)\s*[:=]\s*/i, '').trim();
    k = k.replace(/^Bearer\s+/i, '').trim();
    k = k.replace(/^["'`]+|["'`]+$/g, '').trim();
    return k;
}

let localCustomKeyOverride = '';

// 3. Local Server AI Proxy & Status Gateway
app.get('/api/gemini/status', (req, res) => {
    const key = localCustomKeyOverride || cleanApiKey(process.env.GEMINI_API_KEY) || cleanApiKey(process.env.API_KEY) || cleanApiKey(process.env.VITE_GEMINI_API_KEY);
    res.json({
        ok: true,
        hasServerKey: Boolean(key && key.length >= 15),
        source: localCustomKeyOverride ? 'custom_runtime' : (process.env.GEMINI_API_KEY ? 'environment' : 'none'),
        maskedKey: key && key.length >= 10 ? `${key.slice(0, 6)}...${key.slice(-4)}` : null,
        service: 'AgriMap Local Server Node AI Gateway',
        nodeTime: new Date().toISOString()
    });
});

app.post('/api/gemini/key', (req, res) => {
    const raw = req.body?.apiKey;
    const cleaned = cleanApiKey(raw);
    localCustomKeyOverride = cleaned;
    res.json({
        ok: true,
        hasKey: Boolean(cleaned),
        masked: cleaned ? `${cleaned.slice(0, 6)}...${cleaned.slice(-4)}` : null,
        message: cleaned ? 'Gemini API key set on local server node.' : 'Local server API key cleared.'
    });
});

app.post('/api/gemini/test', async (req, res) => {
    const customKey = cleanApiKey((req.headers['x-gemini-api-key']) || req.body?.customApiKey);
    const key = customKey || localCustomKeyOverride || cleanApiKey(process.env.GEMINI_API_KEY) || cleanApiKey(process.env.API_KEY) || '';
    if (!key || key.length < 15) {
        return res.json({
            success: false,
            ok: false,
            statusCode: 401,
            errorType: 'KEY_MISSING',
            message: 'No Gemini API key found on local server or request.'
        });
    }
    try {
        const PRIMARY_MODEL = 'gemini-4-hydrogen';
        const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
        let lastErr = 'Gemini test failed';
        let lastStatus = 500;
        for (const modelName of [PRIMARY_MODEL, FALLBACK_MODEL]) {
            const fetchUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(key)}`;
            const testRes = await fetch(fetchUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: "Respond with the word 'OK' to verify connection." }] }]
                })
            });
            const data = await testRes.json();
            if (testRes.ok) {
                const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
                return res.json({
                    success: true,
                    ok: true,
                    statusCode: 200,
                    message: `Connection successful! Model ${modelName} responded: "${text.trim() || 'OK'}"`,
                    modelUsed: modelName
                });
            }
            lastStatus = testRes.status;
            lastErr = data?.error?.message || lastErr;
            if (testRes.status !== 404 && testRes.status !== 429 && testRes.status !== 503) break;
        }
        const isPrepayment = String(lastErr).includes('402') || String(lastErr).toLowerCase().includes('prepayment');
        return res.json({
            success: false,
            ok: false,
            statusCode: isPrepayment ? 402 : lastStatus,
            errorType: isPrepayment ? 'PREPAYMENT_DEPLETED' : 'API_ERROR',
            title: isPrepayment ? 'Prepayment Credits Depleted (Code 402)' : 'Gemini Error',
            message: isPrepayment
                ? 'Google AI Studio prepayment credits depleted ($0). Add credits at https://ai.studio/projects or enter a fresh key.'
                : lastErr,
            billingUrl: 'https://ai.studio/projects',
            apiKeyUrl: 'https://aistudio.google.com/apikey'
        });
    } catch (e) {
        return res.json({ success: false, ok: false, statusCode: 500, message: e.message });
    }
});

app.post('/api/gemini/call', async (req, res) => {
    const { contents, config, model } = req.body || {};
    const customKey = cleanApiKey((req.headers['x-gemini-api-key']) || req.body?.customApiKey);
    const key = customKey || localCustomKeyOverride || cleanApiKey(process.env.GEMINI_API_KEY) || cleanApiKey(process.env.API_KEY) || '';
    const PRIMARY_MODEL = 'gemini-4-hydrogen';
    const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
    const normalizedRequested = (!model || /^gemini-(1\.5|2\.|3\.8|pro)/i.test(String(model))) ? PRIMARY_MODEL : String(model);
    const modelsToTry = Array.from(new Set([normalizedRequested, PRIMARY_MODEL, FALLBACK_MODEL]));

    if (!key || key.length < 15) {
        return res.status(401).json({
            success: false,
            error: 'No Gemini API key configured on local server node. Set GEMINI_API_KEY in .env and restart.'
        });
    }

    try {
        let payloadContents = contents;
        if (typeof contents === 'string') {
            payloadContents = [{ role: 'user', parts: [{ text: contents }] }];
        } else if (Array.isArray(contents)) {
            payloadContents = contents;
        } else if (contents && !contents.parts && !Array.isArray(contents)) {
            payloadContents = [{ role: 'user', parts: [{ text: JSON.stringify(contents) }] }];
        }

        let lastErr = 'Cloud Gemini request failed';
        let lastStatus = 502;
        for (const candidateModel of modelsToTry) {
            const genConfig = config && typeof config === 'object' ? { ...config } : undefined;
            if (genConfig && candidateModel.startsWith('gemini-4')) {
                delete genConfig.temperature;
                delete genConfig.topP;
                delete genConfig.topK;
                delete genConfig.candidateCount;
            }
            const fetchUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidateModel)}:generateContent?key=${encodeURIComponent(key)}`;
            const gRes = await fetch(fetchUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: payloadContents,
                    ...(genConfig ? { generationConfig: genConfig } : {})
                })
            });
            const data = await gRes.json();
            if (gRes.ok) {
                const candidate = data.candidates?.[0];
                const textPart = candidate?.content?.parts?.find(p => p.text)?.text || candidate?.content?.parts?.[0]?.text || '';
                return res.json({
                    success: true,
                    text: textPart,
                    candidates: data.candidates,
                    modelUsed: candidateModel
                });
            }
            lastStatus = gRes.status;
            lastErr = data?.error?.message || lastErr;
            if (gRes.status !== 404 && gRes.status !== 429 && gRes.status !== 503) break;
        }

        return res.status(lastStatus).json({
            success: false,
            error: lastErr
        });
    } catch (err) {
        return res.status(502).json({
            success: false,
            error: err?.message || 'Local server node could not reach Google Gemini API.'
        });
    }
});

// 4. Local Plantation Bridge Auth & Hardware Telemetry Gateway (Offline LAN Mode)
const ALLOWED_LOCAL_HARDWARE_COLLECTIONS = new Set([
    'deviceRegistry',
    'plantationFeatures',
    'systemNotifications',
    'agronomistDiagnoses',
    'liveTelemetry',
    'soilTelemetry'
]);
const localBridgeLaunchCodes = new Map();
const localHardwareSessions = new Map();

function getLocalHardwareFile(orgId, collectionName) {
    const dir = path.join(__dirname, 'agrimap_backup', 'hardware', String(orgId).replace(/[^a-zA-Z0-9_-]/g, '_'));
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    return path.join(dir, `${collectionName}.json`);
}

function readLocalHardwareItems(orgId, collectionName) {
    const file = getLocalHardwareFile(orgId, collectionName);
    if (!fs.existsSync(file)) return [];
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeLocalHardwareItems(orgId, collectionName, items) {
    const file = getLocalHardwareFile(orgId, collectionName);
    fs.writeFileSync(file, JSON.stringify(items, null, 2), 'utf8');
}

app.post('/api/bridge/launch-code', (req, res) => {
    const body = req.body || {};
    const { launchCode, moduleId, orgId, userId } = body;
    if (!launchCode || !moduleId || !orgId || !userId) {
        return res.status(400).json({ ok: false, error: 'Missing launchCode, moduleId, orgId, or userId' });
    }
    const localSessionToken = `lst_${crypto.randomBytes(24).toString('hex')}`;
    const expiresAtMs = Date.now() + 90000;
    localHardwareSessions.set(localSessionToken, {
        orgId: String(orgId),
        userId: String(userId),
        moduleId: String(moduleId),
        expiresAtMs: Date.now() + 12 * 60 * 60 * 1000
    });
    localBridgeLaunchCodes.set(String(launchCode), {
        payload: { ...body, localSessionToken },
        localSessionToken,
        expiresAtMs
    });
    res.json({ ok: true, localSessionToken, expiresAt: new Date(expiresAtMs).toISOString() });
});

app.post('/api/bridge/exchange', (req, res) => {
    const { launchCode, moduleId } = req.body || {};
    if (!launchCode) return res.status(400).json({ ok: false, error: 'Missing launchCode' });
    const record = localBridgeLaunchCodes.get(String(launchCode));
    if (!record) return res.status(401).json({ ok: false, error: 'Invalid or already consumed launchCode' });
    localBridgeLaunchCodes.delete(String(launchCode));
    if (Date.now() > record.expiresAtMs) return res.status(401).json({ ok: false, error: 'Launch code expired' });
    if (moduleId && record.payload && record.payload.moduleId !== moduleId) {
        return res.status(403).json({ ok: false, error: 'Module mismatch' });
    }
    res.json({ ok: true, payload: record.payload });
});

function verifyLocalHardwareBearer(req, res) {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
        res.status(401).json({ ok: false, error: 'Missing Bearer localSessionToken' });
        return null;
    }
    const session = localHardwareSessions.get(token);
    if (!session || Date.now() > session.expiresAtMs) {
        res.status(401).json({ ok: false, error: 'Invalid or expired localSessionToken' });
        return null;
    }
    return session;
}

app.get('/api/hardware/:collection', (req, res) => {
    const session = verifyLocalHardwareBearer(req, res);
    if (!session) return;
    const colName = req.params.collection;
    if (!ALLOWED_LOCAL_HARDWARE_COLLECTIONS.has(colName)) {
        return res.status(403).json({ ok: false, error: `Collection "${colName}" is restricted` });
    }
    const items = readLocalHardwareItems(session.orgId, colName);
    res.json({ ok: true, organizationId: session.orgId, collection: colName, items });
});

app.post('/api/hardware/:collection', (req, res) => {
    const session = verifyLocalHardwareBearer(req, res);
    if (!session) return;
    const colName = req.params.collection;
    if (!ALLOWED_LOCAL_HARDWARE_COLLECTIONS.has(colName)) {
        return res.status(403).json({ ok: false, error: `Collection "${colName}" is restricted` });
    }
    const body = req.body || {};
    const incoming = Array.isArray(body.items) ? body.items : [body];
    const existing = readLocalHardwareItems(session.orgId, colName);
    const byId = new Map(existing.map((it) => [String(it.id || it.deviceId), it]));
    const saved = [];
    for (const item of incoming) {
        if (!item || typeof item !== 'object') continue;
        const docId = String(item.id || item.deviceId || `${colName}_${Date.now()}`);
        const stamped = {
            ...item,
            id: docId,
            organizationId: session.orgId,
            updatedAt: new Date().toISOString()
        };
        byId.set(docId, stamped);
        saved.push(stamped);
    }
    writeLocalHardwareItems(session.orgId, colName, Array.from(byId.values()));
    res.json({ ok: true, organizationId: session.orgId, collection: colName, savedCount: saved.length, items: saved });
});

// Global Error Handler
app.use((err, req, res, next) => {
    console.error('Unhandled Server Error:', err);
    res.status(500).json({ error: 'Internal server error occurred.' });
});

// Run server binding to all network interfaces on the machine
const startServer = () => {
    const port = process.env.PORT || DEFAULT_PORT;
    app.listen(port, '0.0.0.0', () => {
        console.log(`================================================================`);
        console.log(`🍇 agrimap Private Local Node initialized                       `);
        console.log(`📡 Server running on http://localhost:${port}                   `);
        console.log(`🌐 Accessible on local WiFi network at your computer's IP       `);
        console.log(`🤖 AI Gemini Gateway active on /api/gemini/call                 `);
        console.log(`================================================================`);
    });
};

startServer();
