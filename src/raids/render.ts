import { ContainerBuilder, SeparatorSpacingSize } from "discord.js";
import {
  ATTENDING_EMOJI,
  COLORS,
  MAYBE_EMOJI,
  MIN_SIGNUPS,
  SIDE_LABEL,
  type RaidSide,
} from "./constants.js";
import { raidUnix, type Raid } from "./repository.js";

export interface SideCounts {
  attending: number;
  maybe: number;
}
export type RaidCounts = Record<RaidSide, SideCounts>;

export const EMPTY_COUNTS: RaidCounts = {
  rsf: { attending: 0, maybe: 0 },
  hcdf: { attending: 0, maybe: 0 },
};

/** Renders user text as a block quote, or nothing if it's empty. */
function quote(text: string | null | undefined): string | undefined {
  const trimmed = text?.trim();
  if (!trimmed) return undefined;
  return trimmed
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function unix(date: Date | null | undefined): number {
  return Math.floor((date ? new Date(date) : new Date()).getTime() / 1000);
}

function signupLines(counts: RaidCounts): string {
  const line = (side: RaidSide) =>
    `**${SIDE_LABEL[side]}** ${ATTENDING_EMOJI} ${counts[side].attending} · ${MAYBE_EMOJI} ${counts[side].maybe}`;
  return `${line("rsf")}\n${line("hcdf")}`;
}

function withFooter(container: ContainerBuilder, raid: Raid): ContainerBuilder {
  return container
    .addSeparatorComponents((s) => s.setDivider(false).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) => t.setContent(`-# Raid ID \`${raid.raidID}\``));
}

function divider(container: ContainerBuilder): ContainerBuilder {
  return container.addSeparatorComponents((s) =>
    s.setDivider(true).setSpacing(SeparatorSpacingSize.Small),
  );
}

/** The announcement post in one side's channel, for any raid status. */
export function buildRaidPost(
  raid: Raid,
  side: RaidSide,
  counts: RaidCounts,
): ContainerBuilder {
  const time = raidUnix(raid);
  const note = quote(side === "rsf" ? raid.note_rsf : raid.note_hcdf);
  const container = new ContainerBuilder();

  switch (raid.status) {
    case "scheduled": {
      const heading =
        side === "rsf" ? "# ⚔️ Raid scheduled" : "# ⚠️ RSF has scheduled a raid";
      const instruction =
        side === "rsf"
          ? "Listen to the event host."
          : "Follow the leaders' instructions.";
      const changed = raid.change_reason
        ? `\n-# Time changed: ${raid.change_reason}`
        : "";

      container
        .setAccentColor(COLORS[side])
        .addTextDisplayComponents((t) =>
          t.setContent(
            `${heading}\n**<t:${time}:F>** · <t:${time}:R>${changed}\nHost: <@${raid.raid_host}>`,
          ),
        );
      divider(container).addTextDisplayComponents((t) =>
        t.setContent(note ? `${instruction}\n${note}` : instruction),
      );
      divider(container).addTextDisplayComponents((t) =>
        t.setContent(
          `### Sign-ups\n${signupLines(counts)}\n-# React ${ATTENDING_EMOJI} if you're coming or ${MAYBE_EMOJI} if you might. ${MIN_SIGNUPS} RSF ${ATTENDING_EMOJI} needed to start.`,
        ),
      );
      break;
    }

    case "started": {
      const server = raid.server === "private" ? "Private" : "Public";
      container
        .setAccentColor(COLORS.started)
        .addTextDisplayComponents((t) =>
          t.setContent(
            `# 🟢 Raid in progress\nStarted <t:${unix(raid.started_at)}:R> on the **${server}** server\nHost: <@${raid.raid_host}>`,
          ),
        );
      if (note) divider(container).addTextDisplayComponents((t) => t.setContent(note));
      divider(container).addTextDisplayComponents((t) =>
        t.setContent(`### Sign-ups\n${signupLines(counts)}`),
      );
      break;
    }

    case "concluded": {
      container
        .setAccentColor(COLORS.concluded)
        .addTextDisplayComponents((t) =>
          t.setContent(
            `# 🏁 Raid concluded\nEnded <t:${unix(raid.ended_at)}:f> · Host: <@${raid.raid_host}>`,
          ),
        );
      divider(container).addTextDisplayComponents((t) =>
        t.setContent(`### Final sign-ups\n${signupLines(counts)}`),
      );
      break;
    }

    case "cancelled": {
      const reason = quote(raid.cancel_reason);
      container
        .setAccentColor(COLORS.cancelled)
        .addTextDisplayComponents((t) =>
          t.setContent(
            `# ❌ Raid cancelled\n~~<t:${time}:F>~~ · Host: <@${raid.raid_host}>${reason ? `\n${reason}` : ""}`,
          ),
        );
      break;
    }
  }

  return withFooter(container, raid);
}

/** The wrap-up message posted in both channels by /raid conclude. */
export function buildConclusionPost(
  raid: Raid,
  counts: RaidCounts,
  imageName: string | undefined,
): ContainerBuilder {
  const note = quote(raid.conclusion_note);
  const container = new ContainerBuilder()
    .setAccentColor(COLORS.concluded)
    .addTextDisplayComponents((t) =>
      t.setContent(
        `# 🏁 Raid concluded\nThanks to everyone who showed up. Host: <@${raid.raid_host}>${note ? `\n${note}` : ""}`,
      ),
    );

  if (imageName) {
    container.addMediaGalleryComponents((gallery) =>
      gallery.addItems((item) =>
        item.setURL(`attachment://${imageName}`).setDescription("Raid team"),
      ),
    );
  }

  divider(container).addTextDisplayComponents((t) =>
    t.setContent(`### Final sign-ups\n${signupLines(counts)}`),
  );
  return withFooter(container, raid);
}

/** A small titled box for ephemeral replies to the person using a command. */
export function panel(title: string, body: string, color: number): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(color)
    .addTextDisplayComponents((t) => t.setContent(`### ${title}\n${body}`));
}
