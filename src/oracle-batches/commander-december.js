'use strict';
var MTG = globalThis.MTG || (globalThis.MTG = {});
MTG.registerOracleBatch({
  "schemaVersion": 1,
  "id": "manual-commander-2026-12",
  "sequence": "manual-002",
  "source": {
    "provider": "Scryfall",
    "endpoint": "https://api.scryfall.com/cards/named",
    "checked": "2026-12-20",
    "announcement": "https://magic.wizards.com/en/news/announcements/commander-banned-and-restricted-december-14-2026"
  },
  "cards": [
    {
      "position": 1,
      "oracleId": "f759d112-76db-4091-a22b-b9f19ab6fa5f",
      "scryfallId": "4069e510-f3f3-4668-9f13-3546fa9bc7c3",
      "semanticClass": "manual-deck-semantic",
      "implementedKeywords": [
        "flying",
        "lifelink"
      ],
      "oracleContracts": [
        "manual-oracle-resolution",
        "activated-ability-cost",
        "spell-draw",
        "flying-evasion",
        "lifelink-life-gain"
      ],
      "rulesCore": "Flying, lifelink\nPay 7 life: Draw seven cards.",
      "raw": {
        "name": "Griselbrand",
        "cost": "{4}{B}{B}{B}{B}",
        "super": [
          "Legendary"
        ],
        "types": [
          "Creature"
        ],
        "subtypes": [
          "Demon"
        ],
        "oracle": "Flying, lifelink\nPay 7 life: Draw seven cards.",
        "_ci": [
          "B"
        ],
        "_oracleId": "f759d112-76db-4091-a22b-b9f19ab6fa5f",
        "_scryfallId": "4069e510-f3f3-4668-9f13-3546fa9bc7c3",
        "_layout": "normal",
        "_set": "inr",
        "_collectorNumber": "115",
        "_rarity": "mythic",
        "power": "7",
        "toughness": "7"
      },
      "catalog": {
        "typeLine": "Legendary Creature — Demon",
        "colorIdentity": [
          "B"
        ],
        "colors": [
          "B"
        ],
        "keywords": [
          "Flying",
          "Lifelink"
        ],
        "commanderLegality": "legal",
        "set": "inr",
        "setName": "Innistrad Remastered",
        "collectorNumber": "115",
        "rarity": "mythic",
        "releasedAt": "2025-01-24"
      }
    },
    {
      "position": 2,
      "oracleId": "52b88034-bf0f-4d29-b776-40ce421f1107",
      "scryfallId": "0483c869-38dc-4b0b-82f3-dd08a1ab985f",
      "semanticClass": "manual-deck-semantic",
      "implementedKeywords": [
        "reach"
      ],
      "oracleContracts": [
        "manual-oracle-resolution",
        "trigger-stack",
        "target-lock-revalidation",
        "spell-destroy",
        "reach-blocking"
      ],
      "rulesCore": "Reach\nWhen this creature enters, for each opponent, destroy target noncreature permanent that player controls. Search your library for up to X Forest cards, where X is the number of permanents destroyed this way, put those cards onto the battlefield tapped, then shuffle.",
      "raw": {
        "name": "Sylvan Primordial",
        "cost": "{5}{G}{G}",
        "super": [],
        "types": [
          "Creature"
        ],
        "subtypes": [
          "Avatar"
        ],
        "oracle": "Reach\nWhen this creature enters, for each opponent, destroy target noncreature permanent that player controls. Search your library for up to X Forest cards, where X is the number of permanents destroyed this way, put those cards onto the battlefield tapped, then shuffle.",
        "_ci": [
          "G"
        ],
        "_oracleId": "52b88034-bf0f-4d29-b776-40ce421f1107",
        "_scryfallId": "0483c869-38dc-4b0b-82f3-dd08a1ab985f",
        "_layout": "normal",
        "_set": "gtc",
        "_collectorNumber": "136",
        "_rarity": "rare",
        "power": "6",
        "toughness": "8"
      },
      "catalog": {
        "typeLine": "Creature — Avatar",
        "colorIdentity": [
          "G"
        ],
        "colors": [
          "G"
        ],
        "keywords": [
          "Reach"
        ],
        "commanderLegality": "legal",
        "set": "gtc",
        "setName": "Gatecrash",
        "collectorNumber": "136",
        "rarity": "rare",
        "releasedAt": "2013-02-01"
      }
    }
  ]
});
