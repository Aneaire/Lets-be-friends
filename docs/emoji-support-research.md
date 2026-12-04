# Emoji support research

Date: 2026-12-04
Scope: messages, comments, reviews, posts, and the composer fields that feed them.

## Current state

There is no emoji picker, no emoji data package, and no emoji artwork set in the
repository. A Unicode property scan of `apps/` finds zero emoji-presentation
characters in application source. The only pictographic characters in the UI are
text symbols used as icons:

- `✓` for notice, verified, and step-complete states, for example
  [profile.tsx](/home/aneaire/Projects/lets-be-friends/apps/web/src/routes/profile.tsx:142)
  and [VerifiedBadge.tsx](/home/aneaire/Projects/lets-be-friends/apps/mobile/src/design-system/atoms/VerifiedBadge.tsx:14).
- `★` for rating summaries, for example
  [companion-profile.tsx](/home/aneaire/Projects/lets-be-friends/apps/web/src/routes/companion-profile.tsx:140)
  and [CompanionCard.tsx](/home/aneaire/Projects/lets-be-friends/apps/mobile/src/design-system/organisms/CompanionCard.tsx:37).

What members can do today:

- Type or paste emoji with the operating system keyboard into any plain text
  field. The value is stored as raw Unicode.
- See emoji rendered by the device font. Message bodies are plain text, for
  example [MessageBubble.tsx](/home/aneaire/Projects/lets-be-friends/apps/web/src/features/messaging/MessageBubble.tsx:47)
  and the mobile comment bubble at
  [CommentBubble.tsx](/home/aneaire/Projects/lets-be-friends/apps/mobile/src/features/social/CommentBubble.tsx:58).

What members cannot do:

- Open a picker from the composer. The web composer has attach and send only at
  [CompactComposer.tsx](/home/aneaire/Projects/lets-be-friends/apps/web/src/features/messaging/CompactComposer.tsx:86).
  The mobile composer has attach and send only at
  [CompactComposer.tsx](/home/aneaire/Projects/lets-be-friends/apps/mobile/src/features/messaging/CompactComposer.tsx:68).
- Choose a skin tone, search by name, or see recently used emoji.
- React to a message or comment with an emoji. Reactions in the product are a
  single like toggle, not an emoji reaction set.

### Two real emoji edge cases

1. Length limits count UTF-16 code units, not visible characters.
   [conversations.ts](/home/aneaire/Projects/lets-be-friends/apps/web/convex/conversations.ts:295),
   [social.ts](/home/aneaire/Projects/lets-be-friends/apps/web/convex/social.ts:815),
   and [reviews.ts](/home/aneaire/Projects/lets-be-friends/apps/web/convex/reviews.ts:226)
   all use `body.length`. One `👍` costs 2, a family emoji with zero-width joiners
   can cost 7 or more. The textarea `maxLength` behaves the same way, so the UI and
   server agree, but a member can hit the limit with fewer visible characters than
   the copy suggests. A future fix is `Intl.Segmenter` grapheme counting on both
   sides.
2. The web app ships a strict Content Security Policy:
   [vercel.json](/home/aneaire/Projects/lets-be-friends/apps/web/vercel.json:16)
   allows `img-src 'self'` plus listed origins, and `connect-src` excludes public
   CDNs. Any picker that fetches data or emoji images from jsDelivr on first open
   will be blocked in production unless the data is bundled or self-hosted.

## What a "provider" means here

Two separate decisions, often sold as one:

1. The data and picker layer: emoji names, keywords, categories, skin tones,
   search, recents, and the UI that shows them.
2. The artwork set: the pictures used to draw an emoji when the app does not want
   the device font.

Mixing them up is the usual source of bad recommendations. A project can use
Emojibase for data, a native picker for UI, and still render with the phone font.

## Web picker options

| Option | Version, React 19 | Data | CSP and offline | License | Fit |
| --- | --- | --- | --- | --- | --- |
| Emoji Mart | 5.6.0, wrapper peer is React 16 to 18 | `@emoji-mart/data` or CDN | Default fetches jsDelivr, shadow DOM injects inline styles | MIT | Legacy default. Last publish April 2024, React 19 needs `--legacy-peer-deps` |
| emoji-picker-react | 5.1.4, React 16.8 to 19 | Bundled, 28 locales | Offline by default, CDN-free, accepts CSP nonce | MIT | Best full picker fit |
| Frimousse | 0.4.0, React 18 and 19 | Emojibase, fetched and cached | Default resolver fetches CDN, custom resolver or self-hosted URL required under this CSP | MIT | Best headless fit for the black and white design |
| emoji-picker-element | 1.29.1, framework neutral | Own IndexedDB database | Bundled or CDN | Apache 2.0 | Web component, less natural in this React codebase |

Notes from the audit sources:

- emoji-mart is still the most downloaded option, about 4.3M weekly downloads, but
  its React wrapper has no React 19 peer range and its default data load goes to
  `cdn.jsdelivr.net`. Both are blockers here.
- emoji-picker-react v5 was rewritten around October 2026 with bundled data, a
  nonce prop, unstyled and primitives entry points, reactions mode, and native
  glyph filtering. About 2.7M weekly downloads.
- Frimousse is the newer headless favorite, built from Emojibase, MIT, about
  9 KB of JavaScript for the picker shell. It is unstyled by design and is the
  natural choice when the picker chrome must match an existing design system.

## Mobile picker options

The app is Expo SDK 57, React Native 0.86.3, React 19.2, New Architecture on.

| Option | Version | Runtime | Notes |
| --- | --- | --- | --- |
| `rn-expo-emoji-picker` | 0.1.1 | JS only, Expo Go compatible | FlashList v2, skin tones, recents, reaction bar, theming, New Architecture only |
| `@softwhere-uz/react-native-emoji-keyboard` | 0.10.0 | JS, iOS, Android, web | Drop-in successor to the unmaintained `rn-emoji-keyboard`, bundled Emoji 17 data, web parity |
| `expo-native-sheet-emojis` | 2.1.2 | Native iOS and Android | 60 FPS native sheet, needs a dev client and native rebuild, no Expo Go |
| `react-native-emoji-popup` | 1.x | Native | Simple native popup, dev client required |

Practical read:

- If speed of integration and Expo Go support matter, use `rn-expo-emoji-picker`.
- If one codebase should cover web and native with the same picker behavior,
  `@softwhere-uz/react-native-emoji-keyboard` is the better long-term bet.
- Use `expo-native-sheet-emojis` only if native feel is worth a native dependency
  and a rebuild in the release pipeline.

## Artwork and data options

| Source | License | Commercial use | Notes |
| --- | --- | --- | --- |
| Emojibase / `emojibase-data` | MIT | Yes | Spec compliant, Emoji 18, 27 locales, shortcode presets, actively maintained. Data only, no artwork |
| Noto Emoji and Noto Color Emoji | SIL OFL 1.1 for fonts, Apache 2.0 for most image files | Yes | Cannot sell the font by itself, keep the notice with redistributed files. Closest to Android rendering |
| Twemoji (`jdecked/twemoji`) | CC BY 4.0 graphics, MIT code | Yes with attribution | The Discord and open web look. Official Twitter maintenance ended, the community fork continues |
| OpenMoji | CC BY-SA 4.0 graphics, LGPL-3.0 code | Yes with attribution and share-alike | Share-alike is a real constraint for a branded product |
| Microsoft Fluent Emoji | MIT | Yes | Keep the notice. Flat, color, 3D, and high contrast sets |
| Apple Color Emoji, Samsung, Meta | Proprietary, no published reuse license | Not established | Do not embed the artwork in the app |

The Unicode character itself is free to type and store in every set. The license
question only appears when the app ships the pictures.

## Community sentiment

- Emoji Mart is the historical default and still has the largest install base,
  but the community has been moving away because it has not published since April
  2024, has open React 19 issues, and forces a CDN fetch or manual data bundling.
  Mastodon's own maintainers documented the pain of upgrading it.
- For new React work, the recurring recommendations are emoji-picker-react v5 for
  a batteries-included picker and Frimousse for a headless, composable picker.
  Liveblocks built Frimousse for its comments product, and it has an official
  shadcn/ui recipe.
- Emojibase is the consensus data layer. Both Frimousse and Mantine's picker
  ship adapters for it, and its maintainers track Unicode and CLDR releases
  faster than the picker packages track Emoji versions.
- On rendering, the practical consensus for chat and social products is native
  emoji in user content. Apps that want a signature look, Discord and Slack for
  example, bundle their own set, but that adds maintenance, licensing, and a look
  that can feel foreign on the member's phone.

## Recommendation

Use Emojibase as the single source of truth, keep native emoji rendering, and add
one picker per platform that matches the existing design language.

### Data

- Add `emojibase-data` and import only the locale and categories the product
  needs. English only for now, with the data shape ready for more locales.
- Do not add a runtime CDN dependency. The web CSP already forbids it, and the
  mobile app should work offline.

### Web

- First choice: `emoji-picker-react` v5 with the unstyled or primitives entry
  point. It supports React 19, ships data offline, takes a CSP nonce, and lets the
  chrome use the existing tokens instead of importing a second visual language.
- Second choice: Frimousse if the team prefers to own the markup completely. Pass
  a self-hosted Emojibase resolver so the default CDN fetch never runs.
- Insert the chosen emoji at the caret in
  [CompactComposer.tsx](/home/aneaire/Projects/lets-be-friends/apps/web/src/features/messaging/CompactComposer.tsx:147)
  and in the comment, review, and post fields in
  [SocialPage.tsx](/home/aneaire/Projects/lets-be-friends/apps/web/src/features/social/SocialPage.tsx:699)
  and [ReviewComposerDialog.tsx](/home/aneaire/Projects/lets-be-friends/apps/web/src/features/social/ReviewComposerDialog.tsx:119).

### Mobile

- First choice: `rn-expo-emoji-picker`, opened from a new icon button beside attach
  in [CompactComposer.tsx](/home/aneaire/Projects/lets-be-friends/apps/mobile/src/features/messaging/CompactComposer.tsx:69),
  plus the comment field in
  [post-comments/[id].tsx](/home/aneaire/Projects/lets-be-friends/apps/mobile/src/app/post-comments/[id].tsx:365).
- If web and native should share one picker, use
  `@softwhere-uz/react-native-emoji-keyboard` instead.
- Keep the emoji button in the neutral icon set. Emoji are social content, but the
  picker trigger is a tool, not a social call to action, so do not color it pink.

### Rendering

- Keep native emoji in message and comment bodies. It is what members expect, it
  costs nothing, and it avoids a colorful artwork set fighting the black and white
  theme.
- If consistency becomes a requirement, self-host Twemoji SVGs or a subsetted
  Noto font, not a remote image CDN. Twemoji needs attribution, Noto needs the
  license notice kept with the files.

### Follow-up fixes, separate from the picker

- Move message, comment, and review limits to grapheme counting with
  `Intl.Segmenter`, so the counter matches what a member sees.
- Decide whether emoji reactions are in scope. A picker and a reaction set are
  different features. Today the like toggle is the only reaction.

## Sources

- emoji-picker-react v5 comparison and migration docs:
  https://github.com/ealush/emoji-picker-react/blob/master/docs/v5/COMPARISON.md
- Emoji Mart repository and issues:
  https://github.com/missive/emoji-mart
- Frimousse repository and docs:
  https://github.com/liveblocks/frimousse
- Emojibase datasets:
  https://emojibase.dev/docs/datasets/
- React Native Directory emoji packages:
  https://reactnative.directory/packages?search=emoji
- Emoji artwork licenses:
  https://lucky.graphics/learn/can-you-use-emojis-commercially-emoji-licenses-2026
- Noto Emoji license:
  https://fonts.google.com/noto/specimen/Noto+Emoji/license
- Twemoji and OpenMoji license summaries:
  https://csscreme.com/freeiconspack/open-emoji
- Native emoji on the web, Nolan Lawson:
  https://nolanlawson.com/2022/04/08/the-struggle-of-using-native-emoji-on-the-web

## Implementation note (2026-12-04)

The picker shipped with a smaller mobile deviation from the first-choice list
above, for production safety:

- Web uses `emoji-picker-react@5.1.4`, lazy loaded inside a popover, with the
  library CSS variables mapped to the existing black and white tokens. It inserts
  at the caret in the message composer, comment and reply fields, post composer,
  and review composer.
- Mobile uses a local `EmojiPickerSheet` fed by `emojibase-data@18.0.0`. Search,
  category chips, skin tone chips, and a seven-column grid live in the existing
  bottom sheet. The 0.x React Native picker packages were rejected because they
  either need native modules that break the Expo web export or are too new for a
  production path.
- The mobile picker is wired into the message composer, the booking thread
  composer, the post comment composer, and the comment reply composer.

Still open, and not part of the picker: grapheme-aware length limits and emoji
reactions on messages and comments.

