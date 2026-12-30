---
title: AI text
description: Show interpreters what the speaker is saying, transcribed and machine-translated, using your own Soniox account.
---

AI text is an optional aid for interpreters. While they are on air, the speaker studio shows
what is being said on another channel, translated into their language. It is machine text and can
be wrong.
Guests never see it, and it makes no audio. For a language nobody can interpret, see
[AI voice](/getting-started/ai-voice/).

It needs an account with [Soniox](https://soniox.com), a paid service outside your server.
Without a key nothing is sent anywhere.

## Set it up

### 1. Save a key

Create an API key in the Soniox console and add credit to the account. In Hallspeak, sign in,
open the menu under your username, choose **AI settings** and save the key under **AI text**. The page checks it
with Soniox and says whether it is accepted.

A Soniox key belongs to one region. Hallspeak uses the default one, so a key made for another
region is rejected.

### 2. Put the original speech on a channel

AI text is made from the audio of a channel. If no channel carries the original speech yet, add
one and switch on **Hidden**: guests do not see it in the event, on prints or by typing its
address. Somebody still has to broadcast on it, from its speaker link, for example with a feed
from the mixer.

### 3. Switch it on for each interpreter

Edit the channel an interpreter speaks on, switch on **AI text**, and choose the source channel
and the language to translate into.

Names and terms come out better if Soniox knows them. **AI context**, in the event's own
settings, takes a few sentences: the topic, the names of the speakers, unusual words.

### 4. Try it

Go live on the source channel and on the interpreter's channel. The **AI text** panel appears in
the interpreter's studio, and the first words follow a few seconds after somebody speaks.
The panel shows the translation; **Show original** adds the words as they were spoken, and the
browser remembers the choice. Numbers are highlighted, Bible references such as 3:16 included.

## What it costs

Soniox charges for the time a connection is open, silence included. In December 2026 its
[price list](https://soniox.com/pricing) gave about $0.18 an hour for real-time translation.

Hallspeak keeps a connection open only while the source channel is live and not muted, and at
least one interpreter on air has the panel switched on. When the source mutes or drops out, the
connection stays open for up to 10 more seconds, so that a short pause does not restart it.

Interpreters who need the same source in the same language share one connection. Each further
language is another connection and is charged separately.

## What leaves your server

Hallspeak sends Soniox the audio of the source channel, the language to translate into and the
event's AI context. It sends no audio of the interpreters, and nothing about guests.

Tell the people who speak on a source channel that an outside company processes their voice.
Soniox describes what it keeps in its [security and privacy](https://docs.soniox.com/security-and-privacy)
pages.

Hallspeak does not store the text. It is gone when the interpreter closes or reloads the studio.

The key stays on the server and is never sent to a browser. It is kept in readable form in
`ai.json` in your data directory, so **anyone with a copy of that directory has the key**,
backups included. Removing the key in AI settings deletes it from the file; to make a key that
has got out useless, delete it in the Soniox console.

If your server's outgoing traffic is filtered, allow `api.soniox.com` and `stt-rt.soniox.com` on
port 443.

## When no text appears

The panel says why. A problem with AI text never interrupts the audio.

| The panel says                              | What to do                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Waiting for … to go on air                  | Nobody is broadcasting on the source channel, or it is disabled                                         |
| … is muted                                  | Unmute the source channel                                                                               |
| No provider key is saved                    | Save one in AI settings                                                                                 |
| The translation service rejected the key    | Replace it in AI settings. Text returns within a minute                                                 |
| The translation account is out of credit    | Add credit at Soniox. Text returns within a minute                                                      |
| The translation service is not answering    | Hallspeak keeps trying. If it lasts, check that the server can reach the two addresses above            |

If there is no panel at all, the channel has no AI text set up, or the interpreter is not on air.
Deleting a source channel switches AI text off on the channels that used it.
