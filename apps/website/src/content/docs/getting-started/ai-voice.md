---
title: AI voice
description: Offer a language nobody can interpret, translated and spoken by Google's Gemini with your own key.
---

An AI voice channel translates another channel and speaks it, for a language you have no
interpreter for. Guests choose it like any other channel and see that it is an **AI voice**. It
runs about 3 to 5 seconds behind the speaker and can be wrong, so an interpreter remains the better
choice where you have one.

It needs a [Gemini API](https://ai.google.dev) key from Google, a paid service outside your server.
Without a key nothing is sent anywhere.

## Set it up

### 1. Save a key

Create a key in [Google AI Studio](https://aistudio.google.com/apikey) and enable billing for its
project. Without billing Google may use what you send to improve its products, and its limits are
too low for an event. In Hallspeak, sign in, open the menu under your username, choose
**AI settings** and save the key under **AI voice**. The page checks it with Google.

### 2. Put the original speech on a channel

An AI voice is made from the audio of a channel that a person broadcasts on. If no channel carries
the original speech yet, add one, and switch on **Hidden** if guests should not see it. Somebody
has to broadcast on it from its speaker link, for example with a feed from the mixer.

An AI voice cannot follow another AI voice.

### 3. Add the channel

Add a channel, choose **AI voice**, and pick the source channel, the language to translate into and
the voice. The kind of a channel cannot be changed later.

- **Preset voice** is one of six voices. It sounds the same whoever speaks.
- **Speaker's own voice** imitates the person speaking. Ask them first.

You can change the voice during an event. Guests hear a short gap.

Names and terms come out better if Gemini knows them. **AI context** in the event's own settings
takes a few sentences: the topic, the names of the speakers, unusual words.

### 4. Try it

Copy the channel's control link from the event page and open it. Go live on the source channel, then
press **Listen in** on the control page. The first words follow a few seconds after somebody speaks.

## During the event

The voice goes on and off air with its source, so nobody has to start or end it. Somebody who
understands the language should still have its **control page** open. It shows whether the voice
works, how many guests listen, what they report and the words as they are spoken. It can be open
on several devices, and it never uses a microphone.

**Mute the voice when a song starts, and unmute it when somebody speaks again.** Gemini is made for
speech. It stays silent through most music, but sometimes invents a sentence. After a mute of
up to ten minutes the voice is back about a second after somebody speaks.

There is no need to mute at the end. A mute stays until somebody ends it, even after the
broadcast and a restart, so a voice left muted starts the next event muted.

The control link gives control of the voice to anyone who has it. **Regenerate** on the
event page makes a new one and closes the pages opened with the old link. Guests notice nothing.

## The mobile app

Versions of the app from before this feature play AI voice channels like any other, but do not mark
them as an AI voice and speak of an interpreter. Ask your guests to update the app before you rely
on the mark.

## What it costs

Google charges for the time the voice runs. In December 2026 that came to about $2.20 an hour
for each AI voice, measured with nearly four hours of speech, and Google's
[price list](https://ai.google.dev/gemini-api/docs/pricing) says what it is today. The number of
guests makes no difference. The words on the control page cost nothing extra.

A voice runs only while its source is live, neither of the two is muted, and somebody listens: a
guest, or you with **Listen in**. After the last guest leaves it runs for 20 more seconds.

Each AI voice also takes a little of your server's processor: about 3% of one core on a
recent computer, more on a small one.

## What leaves your server

Hallspeak sends Google the audio of the source channel, the language and voice you chose and the
event's AI context. It sends nothing about guests.

Tell the people who speak on a source channel that an outside company processes their voice.
Google describes what it keeps in the
[Gemini API terms](https://ai.google.dev/gemini-api/terms).

Hallspeak stores neither the translated audio nor the words.

The key stays on the server and is never sent to a browser. It is kept in readable form in
`ai.json` in your data directory, so **anyone with a copy of that directory has the key**,
backups included. Removing the key in AI settings deletes it from the file; to make a key that
has got out useless, delete it in Google AI Studio.

If your server's outgoing traffic is filtered, allow `generativelanguage.googleapis.com` on
port 443.

## When the voice is silent

The control page says why. A problem with an AI voice never interrupts its source or any
interpreted channel.

| The control page says                       | What to do                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Waiting for … to go on air                  | Nobody is broadcasting on the source channel, or it is disabled                                    |
| … is muted                                  | Unmute the source channel                                                                          |
| This voice is muted                         | Unmute it on the control page                                                                      |
| Ready, but nobody is listening              | Nothing. The voice starts when a guest presses **Listen**                                          |
| The voice is ready                          | Nothing. It is connected and speaks as soon as somebody does                                       |
| Gemini is not answering                     | Hallspeak keeps trying. If it lasts, check that the server can reach the address above             |
| Fetch the admin                             | The key is missing or rejected, or the account is out of credit. The page says which               |
| The source channel was deleted              | Edit the channel and choose another source                                                         |

After a key is replaced in AI settings, or credit is added with Google, the voice returns by itself.
Credit can take a minute to be noticed.
