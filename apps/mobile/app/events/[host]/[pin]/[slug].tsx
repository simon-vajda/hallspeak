import { AI_VOICE_NOTE, showListenRings } from '@hallspeak/client-core/channel';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { channelQueryOptions } from '@/api/queries';
import { systemControls } from '@/audio/now-playing';
import { useNowPlaying } from '@/audio/use-now-playing';
import { ActionButton } from '@/components/action-button';
import { AiVoiceChip } from '@/components/ai-voice-chip';
import { ConnectionLine } from '@/components/connection-line';
import { ErrorState } from '@/components/error-state';
import { GlassSurface } from '@/components/glass-surface';
import { HeaderMenu } from '@/components/header-menu';
import { Icon } from '@/components/icon';
import { ListenTarget } from '@/components/listen-target';
import { LiveBadge } from '@/components/live-badge';
import { Placeholder, PlaceholderLine } from '@/components/placeholder';
import { ScreenHeader } from '@/components/screen-header';
import { rememberEvent } from '@/history/store';
import { eventHref, readChannelParams, reportSheetHref, shareEventHref } from '@/links/route';
import { useListener } from '@/media/use-listener';
import {
  channelCopy,
  LOADING_TARGET_LABEL,
  REPORT_ACTION_LABEL,
  TRY_AGAIN_LABEL,
  targetLabel,
} from '@/screens/channel-copy';
import { BAD_ROUTE_MESSAGE, eventErrorMessage } from '@/screens/event-view';
import { useEventSocket, useServerGate } from '@/socket/provider';
import { currentChannelStatus } from '@/socket/status';
import { useColors, useSurfaces } from '@/theme/provider';
import { column } from '@/theme/shape';
import { radius, spacing } from '@/theme/tokens';
import { type } from '@/theme/typography';

const IOS = Platform.OS === 'ios';
// The stage reserves this much above the report pill so the centred target never sits behind it.
const THUMB_CLEARANCE = 62;

export default function ChannelScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  // Android draws behind the navigation bar, whose height depends on the navigation mode.
  const thumbBottom = IOS ? Math.max(insets.bottom, 34) : insets.bottom + 12;
  const surfaces = useSurfaces();
  const router = useRouter();
  const params = useLocalSearchParams<{ host: string; pin: string; slug: string }>();
  const route = readChannelParams(params.host, params.pin, params.slug);
  const host = route?.host ?? '';
  const pin = route?.pin ?? '';
  const slug = route?.slug ?? '';

  // A channel opened from a link or a scan has no Event screen beneath it, so Android's own
  // pop would land on Home.
  useFocusEffect(
    useCallback(() => {
      if (host === '') {
        return;
      }

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        router.dismissTo(eventHref(host, pin));

        return true;
      });

      return () => subscription.remove();
    }, [router, host, pin]),
  );

  const gate = useServerGate();

  // No channel request runs before the server's version has been read and accepted.
  const query = useQuery({
    ...channelQueryOptions(host, pin, slug),
    enabled: route !== null && gate.check.state === 'ready',
  });
  const view = query.data;
  const { socket, status, channelStatuses, joinChannel, leaveChannel } = useEventSocket();

  // Reaching a channel writes its event down; the channel itself is not remembered.
  useEffect(() => {
    if (view) {
      rememberEvent({ host, pin, name: view.event.name, at: Date.now() });
    }
  }, [view, host, pin]);

  const httpOnline = view?.channel.online;

  // A speaker is already in its channel room from the handshake; a listener has to ask. The
  // join is what makes this channel's status arrive, so it is re-issued on every reconnect.
  useEffect(() => {
    if (!socket || status !== 'connected' || slug === '' || httpOnline === undefined) {
      return;
    }

    void joinChannel(slug, httpOnline).catch(() => {
      // The status stays at its seed. Nothing here may print offline for a failed join.
    });

    return () => leaveChannel(slug);
  }, [socket, status, slug, httpOnline, joinChannel, leaveChannel]);

  const channelStatus = currentChannelStatus(channelStatuses[slug], httpOnline);

  // Intent is reconciled against the live facts rather than toggled by the press, so a
  // broadcast ending clears it, an interpreter dropping holds it, and a lost link outlives
  // it — the audio resumes by itself rather than asking the guest to press Listen again.
  const kind = view?.channel.kind;
  const voice = channelStatus?.voice ?? null;
  const listener = useListener({
    slug,
    kind,
    voice,
    live: channelStatus?.online ?? false,
    muted: channelStatus?.muted ?? null,
    producerId: channelStatus?.producerId ?? null,
    incomingProducerId: channelStatus?.incomingProducerId ?? null,
    ...(channelStatus?.reason === undefined ? {} : { closeReason: channelStatus.reason }),
  });

  // The platform's own controls, held in step with the same intent the target reads, and
  // routed back into the same handlers — so the two can never disagree.
  useNowPlaying(
    systemControls({
      listening: listener.listening,
      paused: listener.paused,
      actionState: listener.actionState,
      isPlaying: listener.isPlaying,
      channelName: view?.channel.name ?? '',
      kind,
      eventName: view?.event.name ?? '',
    }),
    { onPlay: listener.start, onPause: listener.stop },
  );

  if (route === null) {
    return (
      <ErrorState title={BAD_ROUTE_MESSAGE.title} body={BAD_ROUTE_MESSAGE.body} icon="badLink" />
    );
  }

  if (gate.check.state === 'blocked') {
    return (
      <ErrorState title={gate.check.title} body={gate.check.body}>
        <ActionButton
          label="Back to this event"
          icon="back"
          variant="tonal"
          onPress={() => router.dismissTo(eventHref(host, pin))}
        />
      </ErrorState>
    );
  }

  if (query.isError && view === undefined) {
    const message = eventErrorMessage(query.error);

    return <ErrorState title={message.title} body={message.body} />;
  }

  const loading = view === undefined;
  const copy = channelCopy(
    channelStatus === undefined
      ? 'unknown'
      : {
          kind,
          voice,
          requested: listener.listening,
          live: channelStatus.online,
          muted: channelStatus.muted,
          holding: listener.holding,
          linkConnected: listener.linkConnected,
          isPlaying: listener.isPlaying,
          ...(channelStatus.reason === undefined ? {} : { closeReason: channelStatus.reason }),
        },
  );

  return (
    <View style={styles.screen}>
      <ScreenHeader
        backHref={eventHref(host, pin)}
        title={view?.event.name}
        menu={
          <HeaderMenu shareHref={view === undefined ? undefined : shareEventHref({ host, pin })} />
        }
      />
      {/* The stage takes the height the screen has: the target sits in the middle of it,
          and the report action stays at the thumb line however tall the phone is. */}
      <ScrollView
        contentContainerStyle={[styles.stage, { paddingBottom: thumbBottom + THUMB_CLEARANCE }]}
        contentInsetAdjustmentBehavior="never"
      >
        {/* Before the channel is read, the slot is the one line a screen reader hears for the
            loading screen; the placeholders inside it and below are hidden from it. */}
        <View
          accessible={loading}
          accessibilityLabel={loading ? copy.accessibleBadge : undefined}
          accessibilityState={loading ? { busy: true } : undefined}
          style={styles.badgeSlot}
        >
          {copy.badge ? (
            <LiveBadge live={listener.hasLiveDot} label={copy.badge} />
          ) : (
            <Placeholder width={96} height={type.label.lineHeight + 10} />
          )}
        </View>

        {view ? (
          <View style={styles.name}>
            <Text
              numberOfLines={2}
              style={[type.hero, styles.centred, { color: colors.foreground }]}
            >
              {view.channel.name}
            </Text>
            {kind === 'ai_voice' ? (
              <>
                <AiVoiceChip />
                <Text style={[type.note, styles.centred, { color: colors.mutedForeground }]}>
                  {AI_VOICE_NOTE}
                </Text>
              </>
            ) : null}
          </View>
        ) : (
          <PlaceholderLine step="hero" width={180} centred />
        )}

        <ListenTarget
          label={loading ? LOADING_TARGET_LABEL : targetLabel(listener.actionState)}
          active={listener.actionState === 'playing'}
          loading={listener.actionState === 'holding'}
          waiting={listener.actionState === 'waiting'}
          // Muting stops new pulses while the existing rings settle into the target.
          rings={showListenRings(listener.isPlaying, channelStatus?.muted ?? null, voice)}
          muted={channelStatus?.muted === true}
          disabled={loading || listener.actionState === 'unavailable'}
          busy={loading}
          onPress={
            listener.actionState === 'playing' || listener.actionState === 'waiting'
              ? listener.stop
              : listener.start
          }
        />

        {/* Keep the slot's height stable, but show its contents only after Listen. Pausing
            withdraws intent, so the indicator disappears until the guest starts again. */}
        <View style={styles.lineSlot}>
          {listener.listening ? (
            <>
              <ConnectionLine filled={listener.filledBars} />
              {listener.link.kind === 'idle' ? null : (
                <Text style={[type.meta, { color: colors.mutedForeground }]}>
                  {listener.linkLabel}
                </Text>
              )}
            </>
          ) : null}
        </View>

        {/* Held rather than conditional for the same reason: a note appearing must not
            move the target above it. */}
        <View style={styles.noteSlot}>
          {copy.note ? (
            <Text style={[type.body, styles.note, { color: colors.mutedForeground }]}>
              {copy.note}
            </Text>
          ) : null}
        </View>

        {/* The ladder restarted ICE, rebuilt the transport and still found no pair. There is
            no document to reload here, so what is offered is a fresh session. */}
        {listener.restartRecommended ? (
          <ActionButton
            label={TRY_AGAIN_LABEL}
            icon="retry"
            variant="tonal"
            onPress={listener.restart}
          />
        ) : null}
      </ScrollView>

      <View style={[styles.thumbLine, { bottom: thumbBottom }]}>
        {/* Intent makes reporting available, including while the consumer is opening or
            the interpreter is briefly reconnecting. Matches the web's hasRequestedAudio. */}
        {listener.listening ? (
          <GlassSurface
            interactive
            raised
            fallbackColor={IOS ? colors.card : surfaces.high}
            style={styles.reportSurface}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={REPORT_ACTION_LABEL}
              onPress={() => router.push(reportSheetHref(host, pin, slug))}
              style={styles.reportPress}
            >
              <Icon name="report" size={21} color={colors.foreground} strokeWidth={2.1} />
              <Text style={[type.section, { color: colors.foreground }]}>
                {REPORT_ACTION_LABEL}
              </Text>
            </Pressable>
          </GlassSurface>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stage: {
    ...column,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
    paddingHorizontal: 32,
  },
  centred: { textAlign: 'center' },
  name: { alignItems: 'center', gap: 9 },
  badgeSlot: { minHeight: 34, justifyContent: 'center' },
  lineSlot: { minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 8 },
  noteSlot: { minHeight: 40, justifyContent: 'center' },
  note: { maxWidth: 300, textAlign: 'center' },
  thumbLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: spacing.gutter,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  reportSurface: {
    flex: 1,
    maxWidth: spacing.column,
    borderRadius: radius.full,
    height: spacing.control,
    ...(IOS ? {} : { borderWidth: 0 }),
  },
  reportPress: {
    height: spacing.control,
    flexDirection: 'row',
    gap: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
