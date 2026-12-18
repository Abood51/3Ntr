const { Client, GatewayIntentBits, Events } = require('discord.js');
const { joinVoiceChannel, VoiceConnectionStatus, entersState } = require('@discordjs/voice');

const { DISCORD_TOKEN: TOKEN, VOICE_CHANNEL_ID: CHANNEL_ID } = process.env;
if (!TOKEN || !CHANNEL_ID) {
  console.error('ناقص DISCORD_TOKEN أو VOICE_CHANNEL_ID في Variables');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

let connection = null;
let joining = false;

function safeDestroy(c) {
  try {
    if (c && c.state.status !== VoiceConnectionStatus.Destroyed) c.destroy();
  } catch (e) {
    console.error('destroy:', e.message);
  }
}

async function join() {
  if (joining) return;
  joining = true;
  try {
    const channel = await client.channels.fetch(CHANNEL_ID);
    if (!channel?.isVoiceBased()) return console.error('VOICE_CHANNEL_ID مو لروم صوتي');

    safeDestroy(connection);
    const conn = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: true,
    });
    connection = conn;

    conn.on('error', (e) => console.error('خطأ صوت:', e.message));
    conn.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        // ديسكورد ينقل البوت أو يعيد الاتصال، نعطيه فرصة قبل ما نعتبره طلع
        await Promise.race([
          entersState(conn, VoiceConnectionStatus.Signalling, 5_000),
          entersState(conn, VoiceConnectionStatus.Connecting, 5_000),
        ]);
      } catch {
        safeDestroy(conn);
      }
    });
    await entersState(conn, VoiceConnectionStatus.Ready, 30_000);
    console.log(`دخلت الروم: ${channel.name}`);
  } catch (e) {
    console.error('ما قدرت أدخل الروم:', e.message);
    safeDestroy(connection);
    connection = null;
  } finally {
    joining = false;
  }
}

// يرجّعه بس لو الاتصال انتهى فعلاً
function watchdog() {
  if (!connection || connection.state.status === VoiceConnectionStatus.Destroyed) join();
}

client.once(Events.ClientReady, () => {
  console.log(`البوت شغال: ${client.user.tag}`);
  join();
  setInterval(watchdog, 30_000);
});

process.on('unhandledRejection', (e) => console.error(e));
client.login(TOKEN);
