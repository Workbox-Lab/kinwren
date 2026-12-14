// Component gallery. Not shipped and not part of `npm run check`: it is built by
// `npm run preview -w @kinwren/ui` and photographed by `npm run screenshots -w @kinwren/ui`.
// The page reads ?personality=parent|child&scheme=light|dark from the address.
import { createRoot } from 'react-dom/client';
import { ScrollView, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { describeAlert, type AlertWithId } from '../../shared/src/alertsModel';
import { SIGNAL_COPY } from '../../shared/src/signalCopy';
import { SIGNAL } from '../../shared/src/schema';
import { describeSignal, type SignalViewInput } from '../../shared/src/signalFlow';
import {
  AlertCard,
  Banner,
  Button,
  Card,
  ChipGroup,
  EmptyState,
  HoldRing,
  ICON_ELEMENTS,
  Icon,
  ListRow,
  SignalCard,
  StateView,
  StatusChip,
  Text,
  TextField,
  ThemeProvider,
  paletteFor,
  resolvedPairs,
  useTheme,
  type IconName,
  type Personality,
  type Scheme,
} from '../src';
import { GALLERY_COPY as G } from '../src/galleryCopy';

const q = new URLSearchParams(location.search);
const personality: Personality = q.get('personality') === 'child' ? 'child' : 'parent';
const scheme: Scheme = q.get('scheme') === 'dark' ? 'dark' : 'light';

const T = 1_800_000_000_000;
const press = { id: 'sos-0000000000000000', familyId: 'f', at: T };
const queued = { id: press.id, kind: 'sos' as const, familyId: 'f', uid: 'u', pressedAt: T, notBefore: T, attempts: 2, nextAttemptAt: T };
const server = (status: 'accepted' | 'acknowledged', pushAttempted: boolean) => ({
  status,
  pushAttempted,
  receivedAt: T,
  ackAt: status === 'acknowledged' ? T + 1000 : null,
  safeAt: null,
});
const base = { kind: 'sos' as const, press, safeQueued: false, now: T + 60_000 };
const signals: SignalViewInput[] = [
  { ...base, server: null, queued, sending: false },
  { ...base, server: server('accepted', true), queued: null, sending: false },
  { ...base, server: server('acknowledged', true), queued: null, sending: false },
  { ...base, press: { ...press, outcome: 'refused' }, server: null, queued: null, sending: false },
];
const alertDoc = (type: 'sos' | 'pickup' | 'ok', status: 'accepted' | 'acknowledged'): AlertWithId => ({
  id: `${type}${status}`,
  type,
  childUid: 'k',
  childName: 'Mia',
  signalId: 's',
  at: T,
  createdAt: T,
  status,
  ackAt: null,
  safeAt: null,
  locationState: 'fix',
  sharing: 'on',
  fix: { lat: -26.2, lng: 28.04, accuracy: 12, ts: T, ageAtPressMs: 90_000 },
});

function Section(props: { title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Text variant="caption" tone="muted" style={{ textTransform: 'uppercase', letterSpacing: 1 }}>
        {props.title}
      </Text>
      <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 }}>{props.children}</View>
    </View>
  );
}

function AlertSample(props: { type: 'sos' | 'pickup' | 'ok'; status: 'accepted' | 'acknowledged'; state: 'open' | 'seen' }) {
  const v = describeAlert(alertDoc(props.type, props.status), T + 60_000);
  return (
    <AlertCard
      kind={props.type}
      state={props.state}
      title={v.title}
      lines={v.lines}
      absoluteTime="14:02:11"
      relativeTime="1 min ago"
      stateLabel={props.state === 'open' ? G.chipOld : G.chipSeen}
      showDetailsLabel={G.detailsShow}
      hideDetailsLabel={G.detailsHide}
      action={props.state === 'open' && props.type !== 'ok' ? <Button label={G.acknowledge} onPress={() => {}} /> : undefined}
    />
  );
}

function SosCircle(props: { heldMs: number }) {
  const { colors } = useTheme();
  return (
    <HoldRing heldMs={props.heldMs} holdMs={SIGNAL.holdMs} size={200}>
      <View style={{ width: 168, height: 168, borderRadius: 84, backgroundColor: colors.sos, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        <Icon name="alert-octagon" size={44} color={colors.onSos} />
        <Text variant="display" chrome style={{ color: colors.onSos }}>
          {G.sosWord}
        </Text>
      </View>
    </HoldRing>
  );
}

function Swatches() {
  const c = paletteFor(scheme, personality);
  const entries: [string, string][] = [
    ['bg', c.bg], ['surface', c.surface], ['ink', c.ink], ['muted', c.muted], ['border', c.border], ['focus', c.focus],
    ['primary', c.primary], ['primarySoft', c.primarySoft], ['sos', c.sos], ['sosPressed', c.sosPressed],
    ['ok', c.ok.fg], ['info', c.info.fg], ['warn', c.warn.fg], ['danger', c.danger.fg],
  ];
  const pairs = resolvedPairs().filter((p) => p.scheme === scheme && p.personality === personality);
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {entries.map(([n, hex]) => (
          <View key={n} style={{ width: 92, gap: 2 }}>
            <View style={{ height: 36, borderRadius: 8, backgroundColor: hex, borderWidth: 1, borderColor: c.line }} />
            <Text variant="caption">{n}</Text>
            <Text variant="caption" tone="muted">{hex}</Text>
          </View>
        ))}
      </View>
      <Text variant="small" tone="muted">
        {`Contrast pairs checked in this theme: ${pairs.length}. Lowest ratio ${Math.min(...pairs.map((p) => p.ratio)).toFixed(2)}.`}
      </Text>
    </>
  );
}

function Gallery() {
  const t = useTheme();
  const names = Object.keys(ICON_ELEMENTS) as IconName[];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.colors.bg }} contentContainerStyle={{ padding: personality === 'child' ? 20 : 16, gap: 24 }}>
      <Text variant="h1" header>{`${personality} / ${scheme}`}</Text>
      <Section title="Colours">
        <Swatches />
      </Section>
      <Section title="Type">
        {(['display', 'h1', 'h2', 'body', 'bodyStrong', 'small', 'caption'] as const).map((v) => (
          <Text key={v} variant={v}>{`${v} ${t.type[v].fontSize}/${t.type[v].lineHeight}`}</Text>
        ))}
      </Section>
      <Section title="Buttons">
        <Button label={G.primary} fullWidth onPress={() => {}} />
        <Button label={G.primary} size="lg" icon="check" fullWidth onPress={() => {}} />
        <Button label={G.secondary} variant="secondary" fullWidth onPress={() => {}} />
        <Button label={G.quiet} variant="quiet" fullWidth onPress={() => {}} />
        <Button label={G.danger} variant="danger" icon="trash" fullWidth onPress={() => {}} />
        <Button label={G.sos} variant="sos" size="lg" icon="alert-octagon" fullWidth onPress={() => {}} />
        <Button label={G.busy} busy fullWidth onPress={() => {}} />
        <Button label={G.primary} disabled fullWidth onPress={() => {}} />
      </Section>
      <Section title="Status chips">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <StatusChip tone="ok" icon="check-circle" label={G.chipOn} />
          <StatusChip tone="warn" icon="clock" label={G.chipOld} />
          <StatusChip tone="info" icon="info" label={G.chipSeen} />
          <StatusChip tone="urgent" icon="alert-octagon" label={G.chipUrgent} />
          <StatusChip icon="wifi-off" label={G.offline} />
        </View>
      </Section>
      <Section title="Banners">
        <Banner tone="info" title={G.bannerInfoTitle} detail={G.bannerInfoDetail} />
        <Banner tone="warn" title={G.bannerWarnTitle} detail={G.bannerWarnDetail} action={{ label: G.bannerWarnAction, onPress: () => {} }} />
        <Banner tone="urgent" title={G.bannerUrgentTitle} detail={G.bannerUrgentDetail} onClose={() => {}} closeLabel={G.close} />
      </Section>
      <Section title="Cards">
        <Card icon="eye" title={G.cardTitle}><Text>{G.cardBody}</Text></Card>
        <Card tone="soft" icon="shield" title={G.cardTitle}><Text>{G.cardBody}</Text></Card>
        <Card tone="warn" icon="alert-triangle" title={G.cardTitle}><Text>{G.cardBody}</Text></Card>
      </Section>
      <Section title="List rows">
        <ListRow title={G.rowTitle} subtitle={G.rowSubtitle} leading={<Icon name="users" color={t.colors.primary} />} trailing={<StatusChip tone="ok" icon="check" label={G.chipOn} />} />
        <ListRow title={G.place} subtitle={G.placeKind} onPress={() => {}} leading={<Icon name="map-pin" color={t.colors.primary} />} trailing={<Icon name="chevron-right" color={t.colors.muted} />} />
      </Section>
      <Section title="Fields and chips">
        <TextField label={G.fieldLabel} helper={G.fieldHelper} placeholder={G.fieldLabel} />
        <TextField label={G.fieldLabel} error={G.fieldError} />
        <TextField label={G.passwordLabel} secure showLabel={G.showPassword} hideLabel={G.hidePassword} defaultValue="secret" />
        <ChipGroup
          options={[{ value: 'h', label: G.placeKind, icon: 'home' }, { value: 's', label: G.placeKind2, icon: 'users' }, { value: 'o', label: G.placeKind3 }]}
          value="s"
          onChange={() => {}}
        />
      </Section>
      <Section title="Empty and state views">
        <EmptyState icon="hourglass" title={G.emptyTitle} body={G.emptyBody} />
        <StateView kind="loading" message={G.loading} />
        <StateView kind="error" message={G.error} retry={{ label: G.retry, onPress: () => {} }} />
        <StateView kind="offline" message={G.offline} retry={{ label: G.retry, onPress: () => {} }} />
      </Section>
      <Section title="SOS circle with hold ring: 0, half, full">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          <SosCircle heldMs={0} />
          <SosCircle heldMs={SIGNAL.holdMs / 2} />
          <SosCircle heldMs={SIGNAL.holdMs} />
        </View>
        <Text variant="small" tone="muted">{SIGNAL_COPY.holdLabel}</Text>
      </Section>
      <Section title="Child status card (real describeSignal output)">
        {signals.map((input, i) => {
          const v = describeSignal(input);
          return (
            <SignalCard
              key={i}
              stage={v.stage}
              tone={v.tone}
              headline={v.headline}
              lines={v.lines}
              absoluteTime="14:02:11"
              relativeTime="1 min ago"
              showDetailsLabel={G.detailsShow}
              hideDetailsLabel={G.detailsHide}
            />
          );
        })}
      </Section>
      <Section title="Parent alert cards (real describeAlert output)">
        <AlertSample type="sos" status="accepted" state="open" />
        <AlertSample type="pickup" status="accepted" state="open" />
        <AlertSample type="sos" status="acknowledged" state="seen" />
        <AlertSample type="ok" status="accepted" state="seen" />
      </Section>
      <Section title="Icons">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          {names.map((n) => (
            <View key={n} style={{ alignItems: 'center', width: 64, gap: 4 }}>
              <Icon name={n} color={t.colors.ink} />
              <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>{n}</Text>
            </View>
          ))}
        </View>
      </Section>
    </ScrollView>
  );
}

const width = Number(q.get('width')) || 360;
createRoot(document.getElementById('root')!).render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <ThemeProvider personality={personality} scheme={scheme}>
      <View style={{ width, backgroundColor: paletteFor(scheme, personality).bg }}>
        <Gallery />
      </View>
    </ThemeProvider>
  </SafeAreaProvider>,
);
