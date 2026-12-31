import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:sahl_flutter/screens/kyc_screen.dart';
import 'package:sahl_flutter/util/sample_id.dart';

import 'support/app.dart';
import 'support/fake_server.dart';

void main() {
  appTest('unverified: photo, 14 Arabic or Latin digits and name, then in review', (app) async {
    await app.open(const KycScreen());
    expect(find.text('Upload your National ID to use all services.'), findsOneWidget);

    await app.tapText('Submit National ID');
    expect(app.server.count('POST', 'kyc/submissions/'), 0);

    await app.tapText('Scan or upload front of ID');
    await app.tapText('Choose from gallery');
    await app.type('National ID number', '٢٩٨٠٥١٤٠١٠٢٣٤٥');
    await app.type('Full legal name', 'Ahmed Hassan');
    await app.tapText('Submit National ID');

    final sent = latin1.decode(app.server.log.lastWhere((r) => r.url.path.endsWith('submissions/')).bodyBytes);
    expect(sent, contains('29805140102345'));
    expect(sent, contains('filename="front.png"'));
    expect(sent, isNot(contains('back_image')));
    expect(find.text('In review'), findsOneWidget);
    expect(find.text('••••••••••2345'), findsOneWidget);
    expect(find.textContaining('29805140102345'), findsNothing);
  }, setup: (server) => server
    ..kycStatus = 'unverified'
    ..walletAccess = 'withdraw_only');

  appTest('pending in the grace period keeps all services', (app) async {
    await app.open(const KycScreen());
    expect(find.text('All wallet services stay open until 6 January 2027 while we review your National ID.'),
        findsOneWidget);
    expect(find.text('Submit National ID'), findsNothing);
    expect(app.server.count('GET', 'kyc/submissions/7/file/front/'), 1);
    expect(app.server.count('GET', 'kyc/submissions/7/file/back/'), 1);
  }, setup: (server) => server
    ..kycStatus = 'pending'
    ..kycDeadline = '2027-01-06T14:00:00+02:00'
    ..submission = FakeServer.pendingSubmission);

  appTest('approved shows only the last 4 digits', (app) async {
    await app.open(const KycScreen());
    expect(find.text('Your National ID is approved.'), findsOneWidget);
    expect(find.text('••••••••••2345'), findsOneWidget);
    expect(find.text('In review'), findsNothing);
  }, setup: (server) => server.submission = FakeServer.pendingSubmission);

  appTest('rejected shows the note and the form', (app) async {
    await app.open(const KycScreen());
    expect(find.text('Your National ID was rejected. The photo is blurred.'), findsOneWidget);
    expect(find.text('Submit National ID'), findsOneWidget);
  }, setup: (server) => server
    ..kycStatus = 'rejected'
    ..kycNote = 'The photo is blurred.'
    ..walletAccess = 'withdraw_only');

  appTest('paused says what stays open and takes a new upload', (app) async {
    await app.open(const KycScreen());
    expect(
        find.text('You can only withdraw and receive money. Other services stay locked until we approve '
            'your National ID.'),
        findsOneWidget);
    expect(find.text('Submit National ID'), findsOneWidget);
  }, setup: (server) => server
    ..kycPaused = true
    ..walletAccess = 'withdraw_only');

  appTest('a file that is not a photo never leaves the phone', (app) async {
    await app.open(const KycScreen());
    await app.tapText('Scan or upload front of ID');
    await app.tapText('Take a photo');
    expect(find.text('Use a PNG, JPEG or WEBP photo.'), findsOneWidget);
  },
      setup: (server) => server
        ..kycStatus = 'unverified'
        ..walletAccess = 'withdraw_only',
      pickPhoto: (_) async => Uint8List.fromList('<svg/>'.codeUnits));

  appTest('debug builds offer a sample ID', (app) async {
    await app.open(const KycScreen());
    expect(find.text('Use a sample ID'), findsOneWidget);
  }, setup: (server) => server.kycStatus = 'unverified');

  testWidgets('the sample ID is a 1012 by 638 PNG', (tester) async {
    final bytes = (await tester.runAsync(drawSampleId))!;
    expect(photoKind(bytes), 'png');
    final header = ByteData.sublistView(bytes, 16, 24);
    expect((header.getUint32(0), header.getUint32(4)), (1012, 638));
  });

  test('photo types come from the first bytes', () {
    expect(photoKind(Uint8List.fromList([0xFF, 0xD8, 0xFF, 0])), 'jpg');
    expect(photoKind(Uint8List.fromList('RIFF0000WEBP'.codeUnits)), 'webp');
    expect(photoKind(Uint8List.fromList('GIF89a'.codeUnits)), isNull);
    expect(photoKind(Uint8List(0)), isNull);
  });
}
