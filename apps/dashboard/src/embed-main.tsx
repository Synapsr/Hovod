import React from 'react';
import { createRoot } from 'react-dom/client';
import './embed.css';
import { EmbedPlayer } from './components/EmbedPlayer.js';
import { PlayerStringsContext } from './components/watch/player-strings.js';
import { applyDocumentLocale, embedLocale, loadEmbedMessages } from './components/watch/embed-i18n.js';

// Standalone entry for /embed/:playbackId — ships only the player (no dashboard, no router,
// no dashboard message tree: the player's strings are loaded on their own).
const root = createRoot(document.getElementById('root')!);
const locale = embedLocale();

void loadEmbedMessages(locale).then((messages) => {
  applyDocumentLocale(messages.locale);
  root.render(
    <React.StrictMode>
      <PlayerStringsContext.Provider value={messages.player}>
        <EmbedPlayer strings={messages.embed} />
      </PlayerStringsContext.Provider>
    </React.StrictMode>,
  );
});
