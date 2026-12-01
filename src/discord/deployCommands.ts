// src/discord/deployCommands.ts
// Registers slash commands. Needs DISCORD_TOKEN, DISCORD_CLIENT_ID; optional DISCORD_GUILD_ID
// (guild commands update instantly, global ones can take up to an hour).
import dotenv from "dotenv";
import { REST, Routes } from "discord.js";
import { commandDefinitions } from "./commands";

dotenv.config();

const { DISCORD_TOKEN, DISCORD_CLIENT_ID, DISCORD_GUILD_ID } = process.env;

const main = async () => {
  if (!DISCORD_TOKEN || !DISCORD_CLIENT_ID) {
    throw new Error("DISCORD_TOKEN and DISCORD_CLIENT_ID must be set.");
  }
  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);
  const route = DISCORD_GUILD_ID
    ? Routes.applicationGuildCommands(DISCORD_CLIENT_ID, DISCORD_GUILD_ID)
    : Routes.applicationCommands(DISCORD_CLIENT_ID);
  await rest.put(route, { body: commandDefinitions });
  console.log(
    `Registered ${commandDefinitions.length} commands ${DISCORD_GUILD_ID ? `to guild ${DISCORD_GUILD_ID}` : "globally"}.`
  );
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
