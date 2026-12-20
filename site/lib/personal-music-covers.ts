"use client";
import { useCallback, useSyncExternalStore } from "react";

export const coverFileTypes = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const fileLimit = 10 * 1024 * 1024;
const storeName = "covers";
type PersonalCover = { url: string; name: string; image: Blob };
type CoverTrack = { url: string; artist: string; title: string; album: string };

let connection: Promise<IDBDatabase> | undefined;
let loaded: Promise<void> | undefined;
let generation = 0;
const covers = new Map<string, PersonalCover>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());

function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("yinyang-personal-music-covers", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: "url" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => { connection = undefined; throw error; });
  return connection;
}

function loadCovers() {
  const started = generation;
  loaded ??= database().then(db => new Promise<void>((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).getAll();
    request.onsuccess = () => {
      if (started === generation) {
        for (const cover of request.result as PersonalCover[]) covers.set(cover.url, cover);
        notify();
      }
      resolve();
    };
    request.onerror = () => reject(request.error);
  })).catch(error => { if (started === generation) loaded = undefined; throw error; });
  return loaded;
}

function onBrowserErasure(event: StorageEvent) {
  if (event.key !== "yinyang-erasure-event" || !event.newValue) return;
  generation++;
  loaded = undefined;
  covers.clear();
  notify();
}

export function usePersonalCover(url?: string) {
  const subscribe = useCallback((listener: () => void) => {
    if (!url) return () => {};
    window.addEventListener("storage", onBrowserErasure);
    listeners.add(listener);
    void loadCovers().catch(() => {});
    return () => { listeners.delete(listener); };
  }, [url]);
  return useSyncExternalStore(subscribe, () => url ? covers.get(url) : undefined, () => undefined);
}

async function saveCovers(entries: readonly PersonalCover[], removed?: string, onlyMissing = false) {
  await loadCovers();
  const db = await database();
  const saved: PersonalCover[] = [];
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite"), store = tx.objectStore(storeName);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    for (const entry of entries) {
      if (onlyMissing) {
        const existing = store.getKey(entry.url);
        existing.onsuccess = () => {
          if (existing.result === undefined) { store.add(entry); saved.push(entry); }
        };
      } else { store.put(entry); saved.push(entry); }
    }
    if (removed) store.delete(removed);
  });
  for (const entry of saved) covers.set(entry.url, entry);
  if (removed) covers.delete(removed);
  notify();
  return saved.length;
}

async function prepareCover(url: string, file: File): Promise<PersonalCover> {
  if (file.size > fileLimit) throw new Error("Choose an image under 10 MB.");
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpeg = head[0] === 0xff && head[1] === 0xd8;
  const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const webp = String.fromCharCode(...head.subarray(0, 4)) === "RIFF" && String.fromCharCode(...head.subarray(8, 12)) === "WEBP";
  if (!jpeg && !png && !webp) throw new Error("Choose a JPEG, PNG or WebP image.");
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("This image could not be opened."); });
  try {
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the image.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("This image could not be saved.")), "image/webp", .85);
    });
    return { url, name: file.name, image };
  } finally { bitmap.close(); }
}

export async function setPersonalCover(url: string, file: File) {
  const started = generation;
  const cover = await prepareCover(url, file);
  if (started !== generation) throw new Error("Personal covers were cleared. Choose the file again to save it.");
  await saveCovers([cover]);
}

export async function removePersonalCover(url: string) {
  await saveCovers([], url);
}

export async function clearPersonalCovers() {
  generation++;
  if (typeof indexedDB === "undefined") return;
  const db = await database().catch(() => undefined);
  if (!db) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore(storeName).clear();
  });
  loaded = undefined;
  covers.clear();
  notify();
}

const normalized = (part: string) => part.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export function matchCoverFolder<T extends Pick<File, "name" | "webkitRelativePath">>(files: readonly T[], tracks: readonly CoverTrack[]) {
  const paths = new Map<string, T | null>();
  for (const file of files) {
    if (!/\.(jpe?g|png|webp)$/i.test(file.name)) continue;
    const parts = file.webkitRelativePath.split("/").filter(Boolean);
    const stem = normalized(file.name.replace(/\.[^.]+$/, ""));
    const folder = normalized(parts.at(-2) ?? ""), parent = normalized(parts.at(-3) ?? "");
    // Use the trailing folders so selecting either the cover directory or a parent works.
    const key = /^(cover|folder|front)$/.test(stem) ? `album:${parent}/${folder}` : `track:${folder}/${stem}`;
    paths.set(key, paths.has(key) ? null : file);
  }
  return tracks.flatMap(track => {
    const artist = normalized(track.artist), album = normalized(track.album);
    const song = paths.get(`track:${artist}/${normalized(track.title)}`);
    const match = song === undefined && album && album !== "single" ? paths.get(`album:${artist}/${album}`) : song;
    return match ? [{ url: track.url, file: match }] : [];
  });
}

export async function importCoverFolder(files: readonly File[], tracks: readonly CoverTrack[]) {
  const started = generation;
  await loadCovers();
  const matches = matchCoverFolder(files, tracks.filter(track => !covers.has(track.url)));
  const prepared = new Map<File, PersonalCover | null>();
  const entries: PersonalCover[] = [];
  for (const { url, file } of matches) {
    if (!prepared.has(file)) prepared.set(file, await prepareCover(url, file).catch(() => null));
    const cover = prepared.get(file);
    if (cover) entries.push({ ...cover, url });
  }
  // The directory scan can take time. Keep covers added while it was reading.
  if (started !== generation) throw new Error("Personal covers were cleared. Choose the folder again to save them.");
  const saved = entries.length ? await saveCovers(entries, undefined, true) : 0;
  return { saved, failed: matches.length - entries.length };
}
