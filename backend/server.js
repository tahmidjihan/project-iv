import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import cors from 'cors';
import 'dotenv/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOME_DIR = process.env.HOME || '/home/tahmid';
const WORKSPACE_DIR = path.join(HOME_DIR, 'agent-station/workspace');
const AGENTS_FILE = path.join(WORKSPACE_DIR, 'agents.json');
const MEMORY_FILE = path.join(WORKSPACE_DIR, 'MEMORY.md');
const SUBAGENTS_DIR = path.join(WORKSPACE_DIR, 'subagents');
const PTY_BRIDGE = path.join(__dirname, 'pty_bridge.py');

const app = express();
app.use(cors());
const server = createServer(app);
const io = new Server(server, { cors: { origin: "*", methods: ["GET", "POST"] } });

// Global Session Registry
const sessions = new Map();

async function init() {
    await fs.mkdir(WORKSPACE_DIR, { recursive: true }).catch(() => {});
    await fs.mkdir(SUBAGENTS_DIR, { recursive: true }).catch(() => {});
    if (!existsSync(AGENTS_FILE)) {
        const defaultAgents = [{ id: 'qwen', name: 'Qwen Coder', command: 'qwen', persona: '', cwd: WORKSPACE_DIR }];
        await fs.writeFile(AGENTS_FILE, JSON.stringify(defaultAgents, null, 2));
    }
}
init();

io.on('connection', (socket) => {
    console.log(`[Socket] Connected: ${socket.id}`);

    socket.on('get-agents', async () => {
        const data = await fs.readFile(AGENTS_FILE, 'utf-8').catch(() => '[]');
        socket.emit('agents-list', JSON.parse(data));
    });

    socket.on('save-agents', async (agents) => {
        await fs.writeFile(AGENTS_FILE, JSON.stringify(agents, null, 2));
        socket.emit('agents-list', agents);
    });

    socket.on('get-subagents', async () => {
        try {
            const files = await fs.readdir(SUBAGENTS_DIR);
            const subagents = await Promise.all(files.filter(f => f.endsWith('.md')).map(async f => {
                const content = await fs.readFile(path.join(SUBAGENTS_DIR, f), 'utf-8');
                return { name: f.replace('.md', ''), content };
            }));
            socket.emit('subagents-list', subagents);
        } catch (e) { socket.emit('subagents-list', []); }
    });

    socket.on('save-subagent', async ({ name, content }) => {
        await fs.writeFile(path.join(SUBAGENTS_DIR, `${name}.md`), content);
        socket.emit('system-msg', `Subagent ${name} saved`);
    });

    socket.on('read-memory', async () => {
        const content = await fs.readFile(MEMORY_FILE, 'utf-8').catch(() => '');
        socket.emit('memory-content', content);
    });

    socket.on('write-memory', async (content) => {
        await fs.writeFile(MEMORY_FILE, content);
        socket.emit('memory-content', content);
    });

    socket.on('create-session', async ({ agentId, sessionId }) => {
        // If session exists, just join it
        if (sessions.has(sessionId)) {
            const session = sessions.get(sessionId);
            session.listeners.add(socket.id);
            // Send existing history
            socket.emit('output', session.outputCache);
            console.log(`[Session] Socket ${socket.id} joined existing session: ${sessionId}`);
            return;
        }

        const agentsData = JSON.parse(await fs.readFile(AGENTS_FILE, 'utf-8').catch(() => '[]'));
        const agent = agentsData.find(a => a.id === agentId);
        if (!agent) return;

        console.log(`[Session] Creating new session: ${sessionId} for agent: ${agent.name}`);

        const spawnCwd = agent.cwd || WORKSPACE_DIR;
        const fullCommand = agent.persona ? `${agent.command} -i "${agent.persona}"` : `${agent.command} -i ""`;
        
        const child = spawn('python3', [PTY_BRIDGE, fullCommand], {
            stdio: ['pipe', 'pipe', 'pipe'],
            env: { ...process.env, FORCE_COLOR: '1', TERM: 'xterm-256color' },
            cwd: spawnCwd
        });

        const session = {
            child,
            outputCache: '',
            listeners: new Set([socket.id])
        };

        child.stdout.on('data', (data) => {
            const str = data.toString();
            session.outputCache += str;
            if (session.outputCache.length > 50000) session.outputCache = session.outputCache.slice(-50000);
            
            // Broadcast to all active listeners of this session
            session.listeners.forEach(socketId => {
                io.to(socketId).emit('output', str);
            });
        });

        child.on('exit', () => {
            console.log(`[Session] Process exited for: ${sessionId}`);
            sessions.delete(sessionId);
        });

        sessions.set(sessionId, session);
        setTimeout(() => { if (child.stdin.writable) child.stdin.write('\r'); }, 1000);
    });

    socket.on('input', ({ sessionId, input }) => {
        const session = sessions.get(sessionId);
        if (session?.child?.stdin?.writable) {
            session.child.stdin.write(input);
        }
    });

    socket.on('disconnect', () => {
        console.log(`[Socket] Disconnected: ${socket.id}`);
        // Remove socket from all session listener pools
        sessions.forEach(session => {
            session.listeners.delete(socket.id);
        });
    });
});

server.listen(3001, () => console.log(`🚀 ProjectIV 24/7 Hub active on 3001`));
