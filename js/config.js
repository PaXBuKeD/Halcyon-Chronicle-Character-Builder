// ตั้งค่าที่ดึงข้อมูล (แก้ไฟล์นี้ไฟล์เดียวถ้าลิงก์ข้อมูลเปลี่ยน)
// Where the builder loads rules data from at runtime. The site itself stores no book text.
export const CONFIG = {
  // 5eTools data (official books). Change this if the mirror moves.
  dataBase: 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data/',
  // 5eTools homebrew repository (partner books)
  homebrewBase: 'https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/',
  homebrewFiles: [
    'collection/D&D Beyond; D&D Beyond Drops.json',
    "collection/Griffin Macaulay; The Griffon's Saddlebag, Book 1 - 2024.json",
    "collection/Ghostfire Gaming; Grim Hollow - Player's Guide - 2024.json",
    'collection/Avantris; Crooked Moon.json',
    'collection/Keith Baker; Exploring Eberron - 2024.json',
    'class/Mage Hand Press; Gunslinger.json',
    "collection/MonkeyDM; Steinhardt's Guide to the Eldritch Hunt Player Pack.json",
    "collection/Mage Hand Press; Valda's Spire of Secrets - Player Pack.json",
    "collection/Mage Hand Press; Valda's Spire of Secrets - Player Pack 2.json",
    'collection/Keith Baker; Frontiers of Eberron Quickstone.json',
    'collection/Kobold Press; Northlands Worldbook.json',
  ],
  // Partner books the campaign uses only a few entries from: load just the listed arrays,
  // so their items, species and spells do not show up in the pickers
  homebrewPartial: [
    { file: 'collection/Hit Point Press; Humblewood Tales.json', keep: ['optionalfeature'] },
    { file: "collection/Loot Tavern; Heliana's Guide To Monster Hunting.json", keep: ['optionalfeature'] },
    // Tal'Dorei Reborn: Subclasses only (C03 opens Juggernaut, Blood Domain, Moon Domain)
    { file: "collection/Darrington Press; Tal'Dorei Campaign Setting Reborn.json", keep: ['subclass', 'subclassFeature'] },
  ],
  classFiles: ['artificer', 'barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue',
    'sorcerer', 'warlock', 'wizard'],
  // Sources inside the loaded files that the campaign never uses
  ignoreSources: ['CrookedMoon14'],
  // Link used when a player clicks a name to read the full text
  readMoreBase: 'https://5e.tools/',
  // Campaign pages
  // false: the web does not create or update Google Sheets (summary + .json file only), while the sheet is rebuilt
  sheetWrite: false,
  // '2.1': character creation goes onto a copy of the campaign GSheet 2.1 (player copies it, imports the .json by its menu)
  sheetMode: '2.1',
  // false: the web only builds new characters (no level-up / shop-after-play mode); players edit their Sheet during play
  levelup: false,
  // Tally (Worker of halcyon-desk): Discord login + writes the character into the player's sheet. '' = off, .json file only
  tallyApi: 'https://halcyon-desk.momlalalove.workers.dev',
  links: {
    desk: 'https://paxbuked.github.io/halcyon-desk/',
    bugs: 'https://discord.com/channels/1544425759861375116/1576893796879437926',
    sheet21Copy: 'https://docs.google.com/spreadsheets/d/1BovEnx3LzxSikurexhgv2w6vnf82ww7dCgHxR1YVC6s/copy',
    r08: 'https://app.notion.com/p/42a924cae7f881c7a183d5042e846409',
    r01: 'https://app.notion.com/p/429924cae7f881899735d02a171273a4',
    r04: 'https://app.notion.com/p/429924cae7f881eca351c33bd3dc83ef',
    sheetCopy: 'https://docs.google.com/spreadsheets/d/1TT7zebiX7HauUKjtTwkrm0JIsYLD4C5-LOIxIWxMvKg/copy',
  },
  // ลิงก์ Web App ของ Apps Script (Deploy > Web app) ใส่หลัง Deploy แล้ว ปุ่ม "สร้าง Sheet" จะใช้งานได้
  webAppUrl: 'https://script.google.com/macros/s/AKfycbz7YeAztfm6prTrewOHy0kOrEN0nXsIH7GIm_ASW64qW-umbd3Hj2Sbt3zpp3FsIMBStA/exec',
  // Notion lore (Background, Species): the second Apps Script deployment, Execute as "Me", access "Anyone" (README)
  loreUrl: 'https://script.google.com/macros/s/AKfycbwgKCoTOLM0uMPMOIidulWjjvSHa-_7IJWeIusrGWns6n8mUkUIlgmcH9EcYb2uBMoL0w/exec',
  cacheDays: 7,
  maxLevel: 20,
  // ตัวใหม่สร้างได้ถึง Level นี้ (R01: เริ่มที่ Level 1 หรือ 5) Level ต่อจากนั้นใช้โหมดอัปเลเวล
  createMaxLevel: 5,
  // ปุ่มโพสต์สรุปซื้อขายลง thread ของตัวละคร: เปิดเมื่อ DM ใส่ Discord Webhook ในสคริปต์แล้ว (ดู README)
  discordPost: true,
};

// ?data=local loads from ./mirror/ (for testing without internet)
const qs = new URLSearchParams(location.search);
if (qs.get('data') === 'local') {
  CONFIG.dataBase = './mirror/5etools/data/';
  CONFIG.homebrewBase = './mirror/homebrew/';
  CONFIG.noCache = true;
}
