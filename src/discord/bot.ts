// src/discord/bot.ts
import dotenv from "dotenv";
import { Client, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import {
  createDeps,
  routeInteraction,
  handleButton,
  CommandInteractionLike,
  ButtonInteractionLike,
} from "./handlers";

dotenv.config();

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error("DISCORD_TOKEN is not set.");
  process.exit(1);
}

const deps = createDeps();
const client = new Client({ intents: [GatewayIntentBits.Guilds] }); // no privileged intents

client.once(Events.ClientReady, (c) => console.log(`Trivia bot logged in as ${c.user.tag}`));

client.on(Events.Error, (err) => console.error("Discord client error:", err));
client.on(Events.ShardError, (err) => console.error("Discord shard error:", err));
client.on(Events.Warn, (msg) => console.warn("Discord warning:", msg));

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      await routeInteraction(interaction as unknown as CommandInteractionLike, deps);
    } else if (interaction.isButton()) {
      await handleButton(interaction as unknown as ButtonInteractionLike, deps);
    }
  } catch (err) {
    console.error("Interaction error:", err);
    if (interaction.isRepliable()) {
      try {
        const msg = "Something went wrong. Please try again.";
        if (interaction.deferred && !interaction.replied) await interaction.editReply({ content: msg, components: [] });
        else if (interaction.replied) await interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
        else await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
      } catch {
        /* nothing more we can do */
      }
    }
  }
});

const shutdown = () => {
  const timeout = new Promise((r) => setTimeout(r, 5000).unref());
  void Promise.race([
    Promise.allSettled([...deps.games.values()].map((g) => g.stop?.())),
    timeout,
  ]).finally(() => {
    void client.destroy();
    process.exit(0);
  });
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

client.login(token).catch((err) => {
  console.error("Failed to log in to Discord - check DISCORD_TOKEN", err);
  process.exit(1);
});
