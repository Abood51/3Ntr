const {
  Client,
  GatewayIntentBits,
  Events,
} = require("discord.js");

const {
  joinVoiceChannel,
  VoiceConnectionStatus,
  entersState,
} = require("@discordjs/voice");

const token = process.env.DISCORD_TOKEN;
const guildId = process.env.GUILD_ID;
const channelId = process.env.VOICE_CHANNEL_ID;

if (!token || !guildId || !channelId) {
  console.error("Missing DISCORD_TOKEN, GUILD_ID, or VOICE_CHANNEL_ID environment variable.");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

let connection;
let joining = false;

async function connectToVoice() {
  if (joining || !client.isReady()) return;
  joining = true;

  try {
    const guild = await client.guilds.fetch(guildId);
    const channel = await guild.channels.fetch(channelId);

    if (!channel || !channel.isVoiceBased()) {
      throw new Error("VOICE_CHANNEL_ID is not a voice channel, or the bot cannot access it.");
    }

    if (connection) {
      try { connection.destroy(); } catch {}
    }

    connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: true,
    });

    connection.on("error", (error) => {
      console.error("Voice connection error:", error.message);
    });

    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      console.warn("Disconnected from voice; trying to recover...");
      try {
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
        ]);
      } catch {
        console.warn("Could not recover voice connection; reconnecting...");
        setTimeout(() => {
          connection?.destroy();
          connection = undefined;
          connectToVoice().catch(console.error);
        }, 3_000);
      }
    });

    await entersState(connection, VoiceConnectionStatus.Ready, 30_000);
    console.log(`Connected to voice channel: ${channel.name}`);
  } catch (error) {
    console.error("Could not join voice:", error.message);
    setTimeout(() => connectToVoice().catch(console.error), 15_000);
  } finally {
    joining = false;
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);
  await connectToVoice();
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  if (newState.id === client.user?.id &&
      newState.channelId !== channelId) {
    console.warn("Bot was moved or disconnected; returning to configured channel...");
    setTimeout(() => connectToVoice().catch(console.error), 3_000);
  }
});

client.login(token);
