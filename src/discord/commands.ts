// src/discord/commands.ts
import { SlashCommandBuilder } from "discord.js";
import { DIFFICULTIES } from "../utils/difficulty";
import { MAX_ROUNDS, MIN_ROUNDS } from "./session";

export const commandDefinitions = [
  new SlashCommandBuilder()
    .setName("trivia")
    .setDescription("Start a trivia game in this channel")
    .addStringOption((o) =>
      o.setName("topic").setDescription("What should the trivia be about?").setRequired(true).setMaxLength(100)
    )
    .addIntegerOption((o) =>
      o
        .setName("rounds")
        .setDescription(`Number of questions (${MIN_ROUNDS}-${MAX_ROUNDS}, default ${MAX_ROUNDS})`)
        .setMinValue(MIN_ROUNDS)
        .setMaxValue(MAX_ROUNDS)
    )
    .addStringOption((o) =>
      o
        .setName("difficulty")
        .setDescription("Question difficulty (default medium)")
        .addChoices(...DIFFICULTIES.map((d) => ({ name: d, value: d })))
    )
    .toJSON(),
  new SlashCommandBuilder()
    .setName("trivia-stop")
    .setDescription("Stop the trivia game running in this channel")
    .toJSON(),
];
