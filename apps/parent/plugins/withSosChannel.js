// Creates the Android notification channel that SOS and pick-up pushes name in their payload.
// FCM does not create channels, and without one Android shows the push at default importance
// (no heads-up). No library and no permission: three lines of Kotlin in MainApplication.
//
// The id must equal SIGNAL.channelId in packages/shared/src/schema.ts and
// functions/src/contract.ts (contract.test.ts checks this file). A channel's importance is fixed
// once it exists on a phone and the user can change it, so changing the behaviour means a new id.
const { withMainApplication } = require('expo/config-plugins');

const CHANNEL_ID = 'sos_v1';
const MARKER = 'createKinwrenAlertChannel';

const FUNCTION = `
  // Added by plugins/withSosChannel.js. Safe to run on every start: an existing channel is kept.
  private fun ${MARKER}() {
    val manager = getSystemService(android.app.NotificationManager::class.java) ?: return
    val channel = android.app.NotificationChannel(
      "${CHANNEL_ID}",
      "SOS and pick-up alerts",
      android.app.NotificationManager.IMPORTANCE_HIGH
    )
    channel.description = "A child pressed SOS or asked for a pick up"
    channel.enableVibration(true)
    manager.createNotificationChannel(channel)
  }
`;

function addChannel(source) {
  if (source.includes(MARKER)) return source;
  const call = /(override fun onCreate\(\) \{\s*super\.onCreate\(\)\n)/;
  const anchor = /\n {2}override fun onConfigurationChanged/;
  if (!call.test(source) || !anchor.test(source)) {
    throw new Error(
      'withSosChannel: MainApplication.kt has an unexpected shape. Update plugins/withSosChannel.js.',
    );
  }
  return source.replace(call, `$1    ${MARKER}()\n`).replace(anchor, `${FUNCTION}$&`);
}

module.exports = (config) =>
  withMainApplication(config, (c) => {
    if (c.modResults.language !== 'kt') {
      throw new Error('withSosChannel: expected a Kotlin MainApplication.');
    }
    c.modResults.contents = addChannel(c.modResults.contents);
    return c;
  });
module.exports.addChannel = addChannel;
module.exports.CHANNEL_ID = CHANNEL_ID;
