/// Tests replace this, so countdowns follow the test clock.
DateTime Function() now = DateTime.now;

const _months = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

String _two(int value) => value.toString().padLeft(2, '0');

String clockText(DateTime time) => '${_two(time.toLocal().hour)}:${_two(time.toLocal().minute)}';

/// "30 Dec"
String shortDate(DateTime time) =>
    '${time.toLocal().day} ${_months[time.toLocal().month - 1].substring(0, 3)}';

DateTime dayOf(DateTime time) {
  final local = time.toLocal();
  return DateTime(local.year, local.month, local.day);
}

String dayName(DateTime time) {
  // hours, not days: a change of summer time makes one day 23 or 25 hours long
  final away = (dayOf(time).difference(dayOf(now())).inHours / 24).round();
  return switch (away) { -1 => 'Yesterday', 0 => 'Today', 1 => 'Tomorrow', _ => shortDate(time) };
}

String dateAndTime(DateTime time) => '${shortDate(time)} at ${clockText(time)}';

/// The server writes the deadline in Cairo time, so read the date as written.
/// "2027-01-06T14:00:00+02:00" becomes "6 January 2027".
String cairoDate(String iso) {
  final year = iso.substring(0, 4);
  final month = int.parse(iso.substring(5, 7));
  return '${int.parse(iso.substring(8, 10))} ${_months[month - 1]} $year';
}

/// "04:59"
String minutesLeft(Duration left) {
  final seconds = left.isNegative ? 0 : (left.inMilliseconds / 1000).ceil();
  return '${_two(seconds ~/ 60)}:${_two(seconds % 60)}';
}
