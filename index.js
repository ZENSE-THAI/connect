const { Client } = require('discord.js-selfbot-v13');
const WebSocket = require('ws');
require('dotenv').config();

require('./server.js'); // หรือเปลี่ยนถ้ามีไฟล์อื่น

const TOKENS = process.env.DISCORD_TOKENS.split(',');
const GUILD_ID = process.env.GUILD_ID;
const TARGET_VOICE_CHANNEL_ID = process.env.TARGET_VOICE_CHANNEL_ID;

const RECONNECT_INTERVAL = 30000;   // เช็คทุก 30 วิ
const FORCE_CHECK_INTERVAL = 300000; // เช็คทุก 5 นาที

let bots = [];

// ฟังก์ชันตรวจสอบ channel ว่าเป็น voice/stage จริง
async function fetchChannelSafe(client) {
    try {
        const channel = await client.channels.fetch(TARGET_VOICE_CHANNEL_ID);

        if (!channel) {
            console.log(`${client.user.tag}: ไม่พบห้องเสียง`);
            return null;
        }

        const voiceTypes = ["GUILD_VOICE", "GUILD_STAGE_VOICE", 2, 13];

        if (!voiceTypes.includes(channel.type)) {
            console.log(`${client.user.tag}: ห้องนี้ไม่ใช่ voice/stage → type = ${channel.type}`);
            return null;
        }

        return channel;
    } catch (err) {
        console.log(`${client.user.tag}: fetch channel error → ${err.message}`);
        return null;
    }
}


function createBot(token, index) {
    const client = new Client({
        checkUpdate: false
    });

    let ws;
    let isConnected = false;

    client.on('ready', async () => {
        console.log(`Logged in as ${client.user.tag}`);

        await connectToVoiceChannel();
        monitorVoiceState();

        // เปลี่ยนชื่อเล่นเป็น "winter"
        try {
            const guild = client.guilds.cache.get(GUILD_ID);
            if (guild) {
                await guild.members.edit(client.user.id, { nick: 'winter' });
                console.log(`${client.user.tag}: เปลี่ยนชื่อเล่นเป็น 'winter' เรียบร้อย`);
            }
        } catch (err) {
            console.log(`${client.user.tag}: ไม่สามารถเปลี่ยนชื่อเล่น → ${err.message}`);
        }

        // เช็คทุก 5 นาที ใครหลุดให้เข้าห้องใหม่
        setInterval(async () => {
            const me = client.voice?.channel;

            if (!me || me.id !== TARGET_VOICE_CHANNEL_ID) {
                console.log(`${client.user.tag}: ไม่อยู่ในห้อง → รีเชื่อมใหม่`);
                await connectToVoiceChannel();
            } else {
                console.log(`${client.user.tag}: อยู่ในห้องปกติ`);
            }
        }, FORCE_CHECK_INTERVAL);
    });

    function monitorVoiceState() {
        client.on('voiceStateUpdate', (oldState, newState) => {
            if (newState.member?.id === client.user.id) {
                if (!newState.channelId) {
                    isConnected = false;
                    console.log(`${client.user.tag}: หลุดออกจากห้อง → กำลังเชื่อมใหม่`);
                    setTimeout(connectToVoiceChannel, RECONNECT_INTERVAL);
                } else if (newState.channelId === TARGET_VOICE_CHANNEL_ID) {
                    isConnected = true;
                }
            }
        });
    }

    async function connectToVoiceChannel() {
        const guild = client.guilds.cache.get(GUILD_ID);
        if (!guild) {
            console.log(`${client.user.tag}: ไม่พบเซิร์ฟเวอร์`);
            return;
        }

        const channel = await fetchChannelSafe(client);
        if (!channel) {
            console.log(`${client.user.tag}: ห้องเสียงไม่ถูกต้องหรือเข้าถึงไม่ได้`);
            return;
        }

        if (isConnected) return;

        if (!ws || ws.readyState !== WebSocket.OPEN) {
            ws = new WebSocket("wss://gateway.discord.gg/?v=10&encoding=json");
        }

        ws.on("open", () => {
            // authenticate
            ws.send(JSON.stringify({
                op: 2,
                d: {
                    token: token,
                    intents: 0,
                    properties: {
                        $os: "windows",
                        $browser: "chrome",
                        $device: "pc"
                    }
                }
            }));

            // join voice
            ws.send(JSON.stringify({
                op: 4,
                d: {
                    guild_id: GUILD_ID,
                    channel_id: TARGET_VOICE_CHANNEL_ID,
                    self_mute: true,
                    self_deaf: true
                }
            }));

            console.log(`${client.user.tag}: ส่งคำสั่งเข้าห้องแล้ว`);
        });

        ws.on("close", () => {
            isConnected = false;
            console.log(`${client.user.tag}: WebSocket ถูกปิด → จะเชื่อมใหม่`);
            setTimeout(connectToVoiceChannel, RECONNECT_INTERVAL);
        });

        ws.on("error", (err) => {
            console.log(`${client.user.tag}: WebSocket Error → ${err.message}`);
            ws.close();
            setTimeout(connectToVoiceChannel, RECONNECT_INTERVAL);
        });
    }

    client.login(token);
    bots.push({ client, ws, isConnected });
}

TOKENS.forEach((token, index) => {
    createBot(token, index);
});
