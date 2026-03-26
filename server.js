const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);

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

    socket.on('create_room', () => {
        const code = generateRoomCode();
        
        rooms[code] = {
            id: code,
            host: socket.id,
            players: {},
            state: 'waiting'
        };
        
        rooms[code].players[socket.id] = { 
            p: { x: 0, y: 0, z: 0 }, 
            h: 0, 
            spd: 0, 
            steer: 0 
        };
        socketRoomMap[socket.id] = code;
        
        socket.join(code);
        socket.emit('room_created', code);
    });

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

        room.players[socket.id] = { 
            p: { x: 0, y: 0, z: 0 }, 
            h: 0, 
            spd: 0, 
            steer: 0 
        };
        socketRoomMap[socket.id] = code;
        
        socket.join(code);
        socket.emit('joined_room', { code });
        socket.to(code).emit('player_joined', socket.id);
    });

    socket.on('start_race', (data) => {
        const code = socketRoomMap[socket.id];
        if (!code || !rooms[code]) return;
        
        const room = rooms[code];
        
        if (room.host !== socket.id) return;
        if (Object.keys(room.players).length < 2) {
            // Optional: you can remove this check if you want the host to be able to test multiplayer alone
            // socket.emit('error', 'Need at least 2 players to start');
            // return;
        }
        
        room.state = 'racing';
        
        const spawns = {};
        let index = 0;
        for (let playerId in room.players) {
            spawns[playerId] = index++;
        }

        io.to(code).emit('race_start', {
            map: data.map || 0,
            laps: data.laps || 3,
            spawns: spawns
        });
    });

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

        socket.to(code).emit('sync', room.players);
    });

    socket.on('disconnect', () => {
        const code = socketRoomMap[socket.id];
        
        if (code && rooms[code]) {
            delete rooms[code].players[socket.id];
            socket.to(code).emit('player_left', socket.id);
            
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