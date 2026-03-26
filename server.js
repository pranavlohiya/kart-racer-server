const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);

// 🔥 Important for Render
app.get("/", (req, res) => {
    res.send("Server is running");
});

const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

const rooms = {};
const socketRoomMap = {};

function generateRoomCode() {
    let code;
    do {
        code = Math.floor(1000 + Math.random() * 9000).toString();
    } while (rooms[code]);
    return code;
}

io.on('connection', (socket) => {
    console.log(`Player connected: ${socket.id}`);

    // CREATE ROOM
    socket.on('create_room', () => {
        const code = generateRoomCode();

        rooms[code] = {
            id: code,
            host: socket.id,
            players: {},
            state: 'waiting'
        };

        rooms[code].players[socket.id] = {
            id: socket.id,
            spawnIdx: 0,
            p: { x: 0, y: 0, z: 0 },
            h: 0,
            spd: 0,
            steer: 0
        };

        socketRoomMap[socket.id] = code;

        socket.join(code);

        socket.emit('room_created', {
            code: code,
            players: Object.values(rooms[code].players)
        });
    });

    // JOIN ROOM
    socket.on('join_room', (code) => {
        const room = rooms[code];

        if (!room) {
            socket.emit('error', 'Room not found');
            return;
        }

        if (room.state !== 'waiting') {
            socket.emit('error', 'Race already started');
            return;
        }

        if (Object.keys(room.players).length >= 4) {
            socket.emit('error', 'Room is full');
            return;
        }

        const spawnIdx = Object.keys(room.players).length;

        room.players[socket.id] = {
            id: socket.id,
            spawnIdx: spawnIdx,
            p: { x: 0, y: 0, z: 0 },
            h: 0,
            spd: 0,
            steer: 0
        };

        socketRoomMap[socket.id] = code;

        socket.join(code);

        socket.emit('joined_room', {
            code: code,
            players: Object.values(room.players)
        });

        // 🔥 Send updated player list to everyone
        io.to(code).emit('player_joined', Object.values(room.players));
    });

    // START RACE
    socket.on('start_race', (data) => {
        const code = socketRoomMap[socket.id];
        if (!code || !rooms[code]) return;

        const room = rooms[code];

        if (room.host !== socket.id) return;

        room.state = 'racing';

        const spawns = {};
        for (let playerId in room.players) {
            spawns[playerId] = room.players[playerId].spawnIdx;
        }

        io.to(code).emit('race_start', {
            map: data.map || 0,
            laps: data.laps || 3,
            spawns: spawns
        });

        console.log(`🔥 Race started in room ${code}`);
    });

    // SYNC PLAYERS
    socket.on('sync', (data) => {
        const code = socketRoomMap[socket.id];
        if (!code || !rooms[code]) return;

        const room = rooms[code];

        if (room.players[socket.id]) {
            room.players[socket.id].p = data.p;
            room.players[socket.id].h = data.h;
            room.players[socket.id].spd = data.spd;
            room.players[socket.id].steer = data.steer;
        }

        socket.to(code).emit('sync', {
            [socket.id]: room.players[socket.id]
        });
    });

    // DISCONNECT
    socket.on('disconnect', () => {
        const code = socketRoomMap[socket.id];

        if (code && rooms[code]) {
            delete rooms[code].players[socket.id];

            io.to(code).emit('player_left', {
                id: socket.id,
                players: Object.values(rooms[code].players)
            });

            if (Object.keys(rooms[code].players).length === 0) {
                delete rooms[code];
            } else if (rooms[code].host === socket.id) {
                rooms[code].host = Object.keys(rooms[code].players)[0];
            }
        }

        delete socketRoomMap[socket.id];

        console.log(`Player disconnected: ${socket.id}`);
    });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
