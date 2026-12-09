/**
 * Branching dialogue trees, 3-Act Main Story, and 3 Legendary Weapon Side Quests.
 */

export const DIALOGUE_TREES = {
  acharya: {
    speaker: 'Acharya Vashistha',
    role: 'Gurukul Sage',
    getStartNode(ctx) {
      if (ctx.storyAct === 1 && !ctx.flags.vanguardDefeated) {
        return ctx.flags.spokenAcharya ? 'act1_remind' : 'act1_intro';
      }
      if (ctx.storyAct === 1 && ctx.flags.vanguardDefeated) {
        return 'act1_complete';
      }
      if (ctx.storyAct === 2) {
        return 'act2_guidance';
      }
      if (ctx.storyAct === 3 && !ctx.flags.mahasuraDefeated) {
        return 'act3_siege';
      }
      return 'post_victory';
    },
    nodes: {
      act1_intro: {
        text: 'Asuras breach the northern gate of our Gurukul! Take up your Khadga and heavy Gada. Break Vanguard Captain Krura before the ashram falls!',
        choices: [
          {
            label: '[Dharma] "I shall protect the innocent with unwavering discipline." (+20 Dharma)',
            dharma: 20,
            flag: 'spokenAcharya',
            next: 'act1_blessing',
          },
          {
            label: '[Adharma] "They will learn to fear my wrath—none shall be spared." (-20 Dharma)',
            dharma: -20,
            flag: 'spokenAcharya',
            next: 'act1_warn',
          },
        ],
      },
      act1_blessing: {
        text: 'A pure heart channels Tapas swiftly. Strike true—use [Space] to dodge and [F] to parry!',
        choices: [{ label: 'To battle!', close: true }],
      },
      act1_warn: {
        text: 'Fury sharpens the blade, disciple, yet beware lest anger consume your Rta. Go—stop Krura at the northern arch!',
        choices: [{ label: 'Watch me crush them.', close: true }],
      },
      act1_remind: {
        text: 'Vanguard Captain Krura still commands the siege just north of the Gurukul arch. Use your Gada [2] + Right Click to shatter his armor!',
        choices: [{ label: 'On my way.', close: true }],
      },
      act1_complete: {
        text: 'You have saved the Gurukul! Yet Mahasura has stolen the three Celestial Anchors across Agni Ridge, Varuna Temple, and Vayu Cliffs. Receive the sacred Agneyastra to begin Act II!',
        choices: [
          {
            label: 'Accept Agneyastra & Begin Act II',
            action: 'advance_act_2',
            close: true,
          },
        ],
      },
      act2_guidance: {
        getDynamicText(ctx) {
          const alignment =
            ctx.dharma >= 25
              ? 'Your radiant Dharma strengthens your Astras.'
              : ctx.dharma <= -25
              ? 'Dark fury surrounds you—your melee strikes burn fiercely, though sages watch warily.'
              : 'Walk steadily between compassion and strength.';
          return `${alignment} Recover the 3 Celestial Anchors from Agni's Ridge (NW), Varuna's Temple (SE), and Vayu's Cliffs (NE). Seek Tvashta east of Gurukul, Kesari in Dandaka Forest, and Vasuki near the SW cavern for mythic relics.`;
        },
        choices: [{ label: 'I will restore the Anchors.', close: true }],
      },
      act3_siege: {
        text: 'All three Celestial Anchors resonate once more! Storm the Asura Citadel in the far north and confront Demon King Mahasura. When the eclipse peaks, invoke the Brahmastra!',
        choices: [{ label: 'For Rta!', close: true }],
      },
      post_victory: {
        text: 'Rta endures through your deeds, warrior-sage. You may still explore the realms and complete any remaining trials.',
        choices: [{ label: 'Namaste, Acharya.', close: true }],
      },
    },
  },

  tvashta: {
    speaker: 'Tvashta',
    role: "Vishwakarma's Disciple",
    getStartNode(ctx) {
      if (ctx.sideQuests.kavacha === 'completed') return 'done';
      if (ctx.player.meteoriteOre >= 3 && ctx.interactables.solarSolved && ctx.flags.solarGuardianDefeated) return 'ready_forge';
      return 'offer';
    },
    nodes: {
      offer: {
        getDynamicText(ctx) {
          return `I can forge the legendary Sun-Forged Armor (Surya-Kavacha), reducing incoming damage by 35% and boosting weapon damage by 15%! Collect 3 Meteorite Ores (${ctx.player.meteoriteOre}/3), align the 3 Sun Mirrors NE of here (${ctx.interactables.solarSolved ? 'Aligned!' : 'Not aligned'}), and slay the Eclipse Sentinel Surya-Graha (${ctx.flags.solarGuardianDefeated ? 'Defeated!' : 'Guarding Mirrors'}).`;
        },
        choices: [
          { label: '[Dharma] "I shall restore Surya’s light patiently." (+15 Dharma)', dharma: 15, action: 'start_kavacha', close: true },
          { label: 'I will gather the star-metal and clear the mirrors.', action: 'start_kavacha', close: true },
        ],
      },
      ready_forge: {
        text: 'Marvelous! The star-ore glows, the Sun Mirrors focus Surya’s beam, and the Eclipse Sentinel is vanquished! Shall I forge your Surya-Kavacha now?',
        choices: [
          { label: 'Forge Surya-Kavacha!', action: 'complete_kavacha', close: true },
        ],
      },
      done: {
        text: 'The Sun-Forged Kavacha gleams upon your shoulders. May Surya shield you against Mahasura.',
        choices: [{ label: 'Thank you, master smith.', close: true }],
      },
    },
  },

  kesari: {
    speaker: 'Kesari',
    role: 'Vanara Forest Spirit',
    getStartNode(ctx) {
      if (ctx.sideQuests.vanara === 'completed') return 'done';
      const cleansed = ctx.interactables.totems.filter((t) => t.cleansed).length;
      if (cleansed >= 3 && ctx.flags.kumbhaDefeated) return 'claim';
      return 'offer';
    },
    nodes: {
      offer: {
        getDynamicText(ctx) {
          const cleansed = ctx.interactables.totems.filter((t) => t.cleansed).length;
          return `Asuras corrupted Dandaka Grove! Purify the 3 Corrupted Totems (${cleansed}/3) and defeat Kumbha-Rakshasa (${ctx.flags.kumbhaDefeated ? 'Defeated!' : 'Alive'}) to earn the Vanara's enchanted Vajra-Gada!`;
        },
        choices: [
          { label: '[Dharma] "Dandaka Forest shall breathe free again." (+15 Dharma)', dharma: 15, action: 'start_vanara', close: true },
          { label: '[Adharma] "Only the strong deserve that mace. Stand back." (-15 Dharma)', dharma: -15, action: 'start_vanara', close: true },
        ],
      },
      claim: {
        text: 'Jai Hanuman! You cleansed the grove and felled Kumbha-Rakshasa. Wield the Vajra-Gada—its heavy attack shakes the very earth!',
        choices: [{ label: 'Claim Vajra-Gada!', action: 'complete_vanara', close: true }],
      },
      done: {
        text: 'The forest sings your name, friend of the Vanaras!',
        choices: [{ label: 'Farewell, Kesari.', close: true }],
      },
    },
  },

  vasuki: {
    speaker: 'Vasuki-Duta',
    role: 'Naga Seer',
    getStartNode(ctx) {
      if (ctx.sideQuests.naga === 'completed') return 'done';
      if (ctx.flags.nagaCavernEntered && ctx.flags.takshakaDefeated) return 'claim';
      return 'offer';
    },
    nodes: {
      offer: {
        getDynamicText(ctx) {
          return `Deep in the Naga Cavern to the south-west (${ctx.flags.nagaCavernEntered ? 'Cavern Entered!' : 'Not yet entered'}) lies poison mist and the corrupted serpent Takshaka-Spawn (${ctx.flags.takshakaDefeated ? 'Defeated!' : 'Alive'}). Brave the venom hazards and defeat him to claim the Nagastra Twin Blades!`;
        },
        choices: [
          { label: '[Dharma] "I will free your kin from madness." (+15 Dharma)', dharma: 15, action: 'start_naga', close: true },
          { label: '[Adharma] "Their venom blades belong to me." (-15 Dharma)', dharma: -15, action: 'start_naga', close: true },
        ],
      },
      claim: {
        text: 'The serpent guardian rests at last. Take the Nagastra Twin Blades—their venom cuts swiftly through Asura ranks.',
        choices: [{ label: 'Claim Nagastra Twin Blades!', action: 'complete_naga', close: true }],
      },
      done: {
        text: 'Tread silently, wielder of Nagastra.',
        choices: [{ label: 'Peace to the Nagas.', close: true }],
      },
    },
  },
};

export class QuestData {}
