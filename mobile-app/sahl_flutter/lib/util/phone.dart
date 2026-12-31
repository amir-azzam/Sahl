const _arabicDigits = '٠١٢٣٤٥٦٧٨٩';

String toLatinDigits(String text) => text.replaceAllMapped(
    RegExp('[٠-٩]'), (m) => _arabicDigits.indexOf(m[0]!).toString());

String digitsOnly(String text) => toLatinDigits(text).replaceAll(RegExp(r'[^0-9]'), '');

/// "+20 100 000 0112" becomes "01000000112".
String cleanPhone(String typed) => toLatinDigits(typed)
    .replaceAll(RegExp(r'[\s()-]'), '')
    .replaceFirst(RegExp(r'^(\+|00)?20(?=1)'), '0');

/// "010 0000 0112"
String phoneText(String phone) => phone.length == 11
    ? '${phone.substring(0, 3)} ${phone.substring(3, 7)} ${phone.substring(7)}'
    : phone;

/// Empty when the number is good or not finished.
String phoneError(String phone, [String? myPhone]) {
  if (!RegExp(r'^\d*$').hasMatch(phone)) return 'Use numbers only';
  if (phone.length < 11) return '';
  if (!RegExp(r'^01\d{9}$').hasMatch(phone)) return 'Mobile numbers have 11 digits and start with 01';
  if (phone == myPhone) return 'This is your own number';
  return '';
}

bool isPhone(String phone, [String? myPhone]) =>
    phone.length == 11 && phoneError(phone, myPhone).isEmpty;

String initials(String name) => name
    .trim()
    .split(RegExp(r'\s+'))
    .where((word) => word.isNotEmpty)
    .take(2)
    .map((word) => word.substring(0, 1).toUpperCase())
    .join();
