/**
 * Tracks 3-Act Main Story progression, 3 Legendary Weapon side quests,
 * Karma/Dharma alignment, and triggers rewards & endings.
 */
export class QuestManager {
  constructor() {
    this.storyAct = 1; // 1, 2, 3, 4 (complete)
    this.anchors = { agni: false, varuna: false, vayu: false };
    this.flags = {
      spokenAcharya: false,
      vanguardDefeated: false,
      solarGuardianDefeated: false,
      kumbhaDefeated: false,
      nagaCavernEntered: false,
      takshakaDefeated: false,
      mahasuraDefeated: false,
    };
    this.sideQuests = {
      kavacha: 'available', // 'available' | 'active' | 'completed'
      vanara: 'available',
      naga: 'available',
    };
  }

  getActiveTrackerText(player, interactables) {
    let main = { title: 'Chronicle Complete', obj: 'Cosmic Rta is restored. Explore & finish side quests!' };
    if (this.storyAct === 1) {
      if (!this.flags.spokenAcharya) {
        main = { title: 'Act I: The Awakening', obj: 'Speak with Acharya Vashistha in Gurukul Village.' };
      } else if (!this.flags.vanguardDefeated) {
        main = { title: 'Act I: The Awakening', obj: 'Defeat Vanguard Captain Krura north of the Gurukul arch.' };
      } else {
        main = { title: 'Act I: The Awakening', obj: 'Return to Acharya Vashistha to receive Agneyastra.' };
      }
    } else if (this.storyAct === 2) {
      const doneCount = [this.anchors.agni, this.anchors.varuna, this.anchors.vayu].filter(Boolean).length;
      const missing = [];
      if (!this.anchors.agni) missing.push('Agni Ridge (NW)');
      if (!this.anchors.varuna) missing.push('Varuna Temple (SE)');
      if (!this.anchors.vayu) missing.push('Vayu Cliffs (NE)');
      main = {
        title: `Act II: Trial of Elements (${doneCount}/3)`,
        obj: `Defeat Guardians & recover Anchors: ${missing.join(', ')}`,
      };
    } else if (this.storyAct === 3) {
      main = {
        title: 'Act III: The Celestial Siege',
        obj: 'Storm Patala-Durga (Far North) and defeat Demon King Mahasura!',
      };
    }

    const sideLines = [];
    if (this.sideQuests.kavacha === 'active') {
      const ready = player.meteoriteOre >= 3 && interactables.solarSolved && this.flags.solarGuardianDefeated;
      sideLines.push(
        ready
          ? '• Surya-Kavacha: Ready! Return to Tvashta (E of Gurukul)'
          : `• Surya-Kavacha: ${player.meteoriteOre}/3 Ore | Mirrors ${interactables.solarSolved ? '✓' : '✗'} | Sentinel ${this.flags.solarGuardianDefeated ? '✓' : '✗'}`
      );
    }
    if (this.sideQuests.vanara === 'active') {
      const totems = interactables.totems.filter((t) => t.cleansed).length;
      const ready = totems >= 3 && this.flags.kumbhaDefeated;
      sideLines.push(
        ready
          ? '• Vajra-Gada: Ready! Return to Kesari (Dandaka Forest)'
          : `• Vajra-Gada: ${totems}/3 Totems | Kumbha ${this.flags.kumbhaDefeated ? '✓' : '✗'}`
      );
    }
    if (this.sideQuests.naga === 'active') {
      const ready = this.flags.nagaCavernEntered && this.flags.takshakaDefeated;
      sideLines.push(
        ready
          ? '• Nagastra: Ready! Return to Vasuki-Duta'
          : `• Nagastra: Cavern ${this.flags.nagaCavernEntered ? '✓' : '✗'} | Takshaka ${this.flags.takshakaDefeated ? '✓' : '✗'}`
      );
    }

    if (sideLines.length > 0) {
      main.obj += `\n${sideLines.join(' | ')}`;
    }
    return main;
  }

  getActiveWaypoint() {
    if (this.storyAct === 1) {
      if (!this.flags.spokenAcharya || this.flags.vanguardDefeated) return { x: -5, z: 28, label: 'Acharya' };
      return { x: 0, z: -8, label: 'Krura' };
    }
    if (this.storyAct === 2) {
      if (!this.anchors.agni) return { x: -98, z: -82, label: 'Agni Anchor' };
      if (!this.anchors.varuna) return { x: 96, z: 68, label: 'Varuna Anchor' };
      if (!this.anchors.vayu) return { x: 98, z: -82, label: 'Vayu Anchor' };
    }
    if (this.storyAct === 3) {
      return { x: 0, z: -142, label: 'Mahasura' };
    }
    return null;
  }

  getSideQuestWaypoints(player, interactables) {
    const out = [];
    if (this.sideQuests.kavacha === 'active') {
      if (player.meteoriteOre < 3) {
        const ore = interactables.ores.find((o) => !o.collected);
        if (ore) out.push({ x: ore.x, z: ore.z, color: '#fbbf24', label: 'Meteorite Ore' });
      } else if (!interactables.solarSolved) {
        out.push({ x: 56, z: 12, color: '#fbbf24', label: 'Sun Mirrors' });
      } else if (!this.flags.solarGuardianDefeated) {
        out.push({ x: 56, z: 18, color: '#fbbf24', label: 'Eclipse Sentinel' });
      } else {
        out.push({ x: 36, z: 30, color: '#fbbf24', label: 'Tvashta' });
      }
    }
    if (this.sideQuests.vanara === 'active') {
      const totem = interactables.totems.find((t) => !t.cleansed);
      if (totem) out.push({ x: totem.x, z: totem.z, color: '#34d399', label: 'Totem' });
      else if (!this.flags.kumbhaDefeated) out.push({ x: -88, z: 72, color: '#34d399', label: 'Kumbha' });
      else out.push({ x: -68, z: 58, color: '#34d399', label: 'Kesari' });
    }
    if (this.sideQuests.naga === 'active') {
      if (!this.flags.takshakaDefeated || !this.flags.nagaCavernEntered) out.push({ x: -132, z: 102, color: '#2dd4bf', label: 'Takshaka' });
      else out.push({ x: -114, z: 90, color: '#2dd4bf', label: 'Vasuki' });
    }
    return out;
  }

  getNPCBadgeState(npcId, player, interactables) {
    if (npcId === 'acharya') {
      if (this.storyAct === 1 && this.flags.vanguardDefeated) return 'ready';
      if (this.storyAct === 1 && !this.flags.spokenAcharya) return 'available';
      return this.storyAct === 4 ? 'completed' : 'active';
    }
    if (npcId === 'tvashta') {
      if (this.sideQuests.kavacha === 'completed') return 'completed';
      if (player.meteoriteOre >= 3 && interactables.solarSolved && this.flags.solarGuardianDefeated) return 'ready';
      return this.sideQuests.kavacha;
    }
    if (npcId === 'kesari') {
      if (this.sideQuests.vanara === 'completed') return 'completed';
      const totems = interactables.totems.filter((t) => t.cleansed).length;
      if (totems >= 3 && this.flags.kumbhaDefeated) return 'ready';
      return this.sideQuests.vanara;
    }
    if (npcId === 'vasuki') {
      if (this.sideQuests.naga === 'completed') return 'completed';
      if (this.flags.nagaCavernEntered && this.flags.takshakaDefeated) return 'ready';
      return this.sideQuests.naga;
    }
    return 'available';
  }

  getJournalEntries(player, interactables) {
    const tracker = this.getActiveTrackerText(player, interactables);
    const cleanedTotems = interactables.totems.filter((t) => t.cleansed).length;
    const kavachaReady = player.meteoriteOre >= 3 && interactables.solarSolved && this.flags.solarGuardianDefeated;
    const vanaraReady = cleanedTotems >= 3 && this.flags.kumbhaDefeated;
    const nagaReady = this.flags.nagaCavernEntered && this.flags.takshakaDefeated;
    return [
      {
        title: `Main Story — ${tracker.title}`,
        status: this.storyAct === 4 ? 'Completed' : 'In Progress',
        desc: tracker.obj,
      },
      {
        title: 'Quest of the Sun-Forged Armor (Surya-Kavacha)',
        status: this.sideQuests.kavacha === 'completed'
          ? 'Completed'
          : kavachaReady
          ? 'Ready to Claim (Tvashta)'
          : `${this.sideQuests.kavacha === 'active' ? 'Active: ' : ''}${player.meteoriteOre}/3 Ore | Mirrors ${interactables.solarSolved ? 'Aligned' : 'Unaligned'} | Sentinel ${this.flags.solarGuardianDefeated ? 'Slain' : 'Alive'}`,
        desc: 'Speak with Tvashta (E of Gurukul). Gather 3 Meteorite Ores, align the 3 Sun Mirrors, defeat Surya-Graha, and claim Surya-Kavacha (-35% damage taken, +15% weapon damage).',
      },
      {
        title: "The Vanara's Lost Mace (Vajra-Gada)",
        status: this.sideQuests.vanara === 'completed'
          ? 'Completed'
          : vanaraReady
          ? 'Ready to Claim (Kesari)'
          : `${this.sideQuests.vanara === 'active' ? 'Active: ' : ''}${cleanedTotems}/3 Totems | Kumbha ${this.flags.kumbhaDefeated ? 'Slain' : 'Alive'}`,
        desc: 'Speak with Kesari in Dandaka Forest (SW). Shatter 3 Corrupted Totems, slay Kumbha-Rakshasa, and unlock Vajra-Gada (seismic heavy slam).',
      },
      {
        title: "The Naga's Twin Blades (Nagastra)",
        status: this.sideQuests.naga === 'completed'
          ? 'Completed'
          : nagaReady
          ? 'Ready to Claim (Vasuki)'
          : `${this.sideQuests.naga === 'active' ? 'Active: ' : ''}Cavern ${this.flags.nagaCavernEntered ? 'Entered' : 'Unvisited'} | Takshaka ${this.flags.takshakaDefeated ? 'Slain' : 'Alive'}`,
        desc: 'Speak with Vasuki-Duta near the SW cavern. Brave the Naga Cavern venom trial, defeat Takshaka-Spawn, and unlock Nagastra Twin Blades (5-hit venom combo).',
      },
    ];
  }

  onBossDefeated(bossId, player, notify) {
    if (bossId === 'vanguard_captain') {
      this.flags.vanguardDefeated = true;
      notify('Vanguard Captain Krura defeated! Return to Acharya Vashistha.');
    } else if (bossId === 'agni_guardian') {
      this.anchors.agni = true;
      if (!player.unlockedAstras.includes('varunastra')) {
        player.unlockAstra('varunastra');
        notify('Agni Anchor restored! Unlocked Varunastra (Water Wave)!');
      } else {
        notify('Agni Anchor restored!');
      }
      this._checkAct3Transition(player, notify);
    } else if (bossId === 'varuna_guardian') {
      this.anchors.varuna = true;
      if (!player.unlockedAstras.includes('vayavyastra')) {
        player.unlockAstra('vayavyastra');
        notify('Varuna Anchor restored! Unlocked Vayavyastra (Gale Blades)!');
      } else {
        notify('Varuna Anchor restored!');
      }
      this._checkAct3Transition(player, notify);
    } else if (bossId === 'vayu_guardian') {
      this.anchors.vayu = true;
      if (!player.unlockedAstras.includes('varunastra')) {
        player.unlockAstra('varunastra');
      }
      if (!player.unlockedAstras.includes('vayavyastra')) {
        player.unlockAstra('vayavyastra');
      }
      notify('Vayu Anchor restored!');
      this._checkAct3Transition(player, notify);
    } else if (bossId === 'solar_guardian') {
      this.flags.solarGuardianDefeated = true;
      notify('Eclipse Sentinel Surya-Graha defeated! Return to Tvashta once ores & mirrors are ready.');
    } else if (bossId === 'kumbha_rakshasa') {
      this.flags.kumbhaDefeated = true;
      notify('Kumbha-Rakshasa defeated! Speak to Kesari if totems are purified.');
    } else if (bossId === 'takshaka_spawn') {
      this.flags.takshakaDefeated = true;
      notify('Takshaka-Spawn defeated! Return to Vasuki-Duta for Nagastra!');
    } else if (bossId === 'mahasura') {
      this.flags.mahasuraDefeated = true;
      this.storyAct = 4;
      return 'ending';
    }
    return null;
  }

  _checkAct3Transition(player, notify) {
    if (this.storyAct === 2 && this.anchors.agni && this.anchors.varuna && this.anchors.vayu) {
      this.storyAct = 3;
      player.unlockAstra('brahmastra');
      notify('Act III Begins! All Anchors restored & BRAHMASTRA awakened! Storm the Northern Citadel!');
    }
  }

  executeAction(action, player, notify) {
    if (action === 'advance_act_2') {
      this.storyAct = 2;
      player.unlockAstra('agneyastra');
      player.activeAstra = 'agneyastra';
      notify('Act II Begins! Unlocked Divya Astra: AGNEYASTRA (Fire)!');
    } else if (action === 'start_kavacha') {
      if (this.sideQuests.kavacha === 'available') this.sideQuests.kavacha = 'active';
    } else if (action === 'complete_kavacha') {
      this.sideQuests.kavacha = 'completed';
      player.hasKavacha = true;
      player.refreshWeaponVisual();
      notify('QUEST COMPLETE! Equipped Surya-Kavacha (-35% Damage Taken, +15% Radiant Damage)!');
    } else if (action === 'start_vanara') {
      if (this.sideQuests.vanara === 'available') this.sideQuests.vanara = 'active';
    } else if (action === 'complete_vanara') {
      this.sideQuests.vanara = 'completed';
      player.unlockWeapon('vajra_gada');
      notify("QUEST COMPLETE! Claimed Vanara's Vajra-Gada!");
    } else if (action === 'start_naga') {
      if (this.sideQuests.naga === 'available') this.sideQuests.naga = 'active';
    } else if (action === 'complete_naga') {
      this.sideQuests.naga = 'completed';
      player.unlockWeapon('nagastra');
      notify('QUEST COMPLETE! Claimed Nagastra Twin Blades!');
    }
  }

  getEndingSummary(player) {
    if (player.dharma >= 25) {
      return {
        title: 'Ending: Radiant Guardian of Rta',
        text: 'Through compassion and righteous Dharma, you purified the Astral Realms without yielding to hatred. The Devas crown you Eternal Protector of the Gurukul and Keeper of the Celestial Anchors.',
      };
    }
    if (player.dharma <= -25) {
      return {
        title: 'Ending: Wrathful Asura-Slayer',
        text: 'You shattered Mahasura with merciless fury. Rta is salvaged, yet the sages whisper of the terrifying fire in your gaze—a new sovereign whom even the Asuras dare not name.',
      };
    }
    return {
      title: 'Ending: Balanced Astral Sage',
      text: 'Walking the razor’s edge between mercy and wrath, you restored the three Celestial Anchors and ushered in a peaceful new Yuga.',
    };
  }

  serialize() {
    return {
      storyAct: this.storyAct,
      anchors: this.anchors,
      flags: this.flags,
      sideQuests: this.sideQuests,
    };
  }

  deserialize(data) {
    if (!data) return;
    this.storyAct = data.storyAct ?? 1;
    if (data.anchors) this.anchors = { ...this.anchors, ...data.anchors };
    if (data.flags) this.flags = { ...this.flags, ...data.flags };
    if (data.sideQuests) this.sideQuests = { ...this.sideQuests, ...data.sideQuests };
    if (this.sideQuests.kavacha === 'completed') this.flags.solarGuardianDefeated = true;
    if (this.sideQuests.naga === 'completed') this.flags.nagaCavernEntered = true;
  }
}
