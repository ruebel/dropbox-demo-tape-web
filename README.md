<img src="./public/android-icon-192x192.png" alt="login screen" width="100px" />

# Dropbox Demo Tape

> A collaborative playlist app built on Dropbox

https://dropbox-demo-tape.vercel.app/

## Overview

- Create and listen to collaborative playlists in Dropbox
- Anyone with permissions to the file in Dropbox can collaborate

### Login

Log in to Dropbox to start

<img src="./images/login.png" alt="login screen" width="50%" />

### Playlists

- View all of the playlists you have access to
- Playlists are saved as `.mix` files in Dropbox
- Playlists can be shared with friends by giving them access to your `.mix` files

<img src="./images/playlists.png" alt="playlists view" width="50%" />

### Listen to your Playlists

<img src="./images/playlist.png" alt="playlist view" width="50%" />

### Edit Playlist

Edit playlist details.

<img src="./images/editPlaylist.png" alt="playlist edit" width="50%" />

Select tracks from Dropbox.

_You won't need to reselect the tracks when you upload new versions as long as the file name stays the same._

<img src="./images/selectTracks.png" alt="select tracks" width="50%" />

### Folder Playlists

Choose "Sync a folder" when you create a playlist to make a playlist from a Dropbox folder.

- Every audio file directly in the folder is in the playlist. Check "Include subfolders" to also add the audio files in its subfolders, at any depth. You can change this on the edit page.
- New files show up and deleted files go away while the playlist is open.
- Tracks are in file name order ("Track 2" comes before "Track 10"). Tracks from the same subfolder stay together. Drag tracks on the edit page to change the order. New files then go at the end. "Sort A–Z" goes back to file name order.
- The `.mix` file is saved in the folder, so sharing the folder also shares the playlist.
- The playlist is named after the folder unless you type another title.

### Track Notes

The notes panel shows the playing track's Notes, Lyrics, and Chords. On a phone, open them from the player.

- Notes and lyrics are markdown. Switch between Preview and Source to see the formatting or the plain text.
- Chords are plain text in a monospace font, so chords line up over the words. Long lines scroll sideways.
- A time such as `1:20` plays the track from that point when you click it.
- The notes save in the `.mix` file, so everyone with access to the playlist sees them. If two people change the same text at once, the app keeps the other person's text and shows yours to copy.
- When someone else changes a text you have not seen, the track's notes icon turns blue, and a dot marks the Notes, Lyrics, or Chords button. Hover over the icon to see who changed what, and when. A text counts as seen once it shows in the panel.
- Type `@` in Notes or Lyrics to tag someone who has access to the playlist. Tags show the person's name, and your own tags stand out. Tags send no notification.

## Technology

- [React](https://react.dev/)
- [Typescript](https://www.typescriptlang.org/)
- [Jotai](https://jotai.org/)
- [NextJS](https://nextjs.org/)
- [Vercel](https://vercel.com/)

## Development

To install dependencies

```console
npm install
```

To run locally

```console
npm run dev
```

### Dropbox Client Id

You will need a dropbox client id

1. [Create an app](https://www.dropbox.com/developers/apps?)
2. Add `{your_deployment_url}/auth` to the `Redirct URIs`
3. Copy the App key and update the key in `./constants.ts`
