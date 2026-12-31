import 'package:flutter/foundation.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../util/dates.dart';
import '../util/sample_id.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/icons.dart';
import '../widgets/ui.dart';

const _maxPhotoBytes = 5 * 1024 * 1024;

/// The file type from its first bytes, or null when the server would refuse it.
String? photoKind(Uint8List bytes) {
  bool starts(List<int> head, [int at = 0]) =>
      bytes.length >= at + head.length && listEquals(bytes.sublist(at, at + head.length), head);
  if (starts([0x89, 0x50, 0x4E, 0x47])) return 'png';
  if (starts([0xFF, 0xD8, 0xFF])) return 'jpg';
  if (starts('RIFF'.codeUnits) && starts('WEBP'.codeUnits, 8)) return 'webp';
  return null;
}

/// National ID: upload, in review, approved, rejected or paused.
class KycScreen extends StatefulWidget {
  const KycScreen({super.key});

  @override
  State<KycScreen> createState() => _KycScreenState();
}

class _KycScreenState extends State<KycScreen> with ActionRunner {
  final _number = TextEditingController();
  final _name = TextEditingController();
  Kyc? _kyc;
  String _loadError = '';
  Uint8List? _front, _back;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _number.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loadError = '');
    try {
      final kyc = await AppScope.read(context).api.kyc();
      if (mounted) setState(() => _kyc = kyc);
    } on ApiException catch (e) {
      if (mounted) setState(() => _loadError = e.message);
    }
  }

  void _setPhoto(bool isBack, Uint8List bytes) {
    final problem = bytes.length > _maxPhotoBytes
        ? 'The photo must be 5 MB or smaller.'
        : (photoKind(bytes) == null ? 'Use a PNG, JPEG or WEBP photo.' : '');
    setState(() {
      error = problem;
      if (problem.isNotEmpty) return;
      if (isBack) {
        _back = bytes;
      } else {
        _front = bytes;
      }
    });
  }

  Future<void> _pick(bool isBack) async {
    final pickPhoto = AppScope.read(context).pickPhoto;
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      useSafeArea: true,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListRow(
                  title: 'Take a photo',
                  leading: const SahlIcon('camera'),
                  onTap: () => Navigator.pop(context, ImageSource.camera)),
              ListRow(
                  title: 'Choose from gallery',
                  leading: const SahlIcon('upload'),
                  onTap: () => Navigator.pop(context, ImageSource.gallery)),
            ],
          ),
        ),
      ),
    );
    if (source == null) return;
    final bytes = await pickPhoto(source);
    if (bytes != null && mounted) _setPhoto(isBack, bytes);
  }

  Future<void> _useSample() async {
    final front = await drawSampleId();
    final back = await drawSampleId(isBack: true);
    if (!mounted) return;
    _setPhoto(false, front);
    _setPhoto(true, back);
    if (_number.text.isEmpty) _number.text = '29805140102345';
    if (_name.text.isEmpty) _name.text = AppScope.read(context).wallet.profile?.name ?? '';
    setState(() {});
  }

  Future<void> _submit() => run(() async {
        final services = AppScope.read(context);
        UploadFile file(Uint8List bytes, String side) => (bytes: bytes, name: '$side.${photoKind(bytes)}');
        await services.api.submitKyc(_number.text, _name.text.trim(), file(_front!, 'front'),
            _back == null ? null : file(_back!, 'back'));
        services.wallet.refreshAll();
        await _load();
      });

  @override
  Widget build(BuildContext context) {
    final wallet = AppScope.of(context).wallet;
    final kyc = _kyc;
    return SahlPage(
      title: 'National ID',
      children: [
        if (kyc == null)
          LoadMessage(error: _loadError, onRetry: _load)
        else if (kyc.canSubmit)
          ..._form(kyc, wallet.card?.isLive ?? false)
        else
          ..._submitted(kyc, wallet.card?.isLive ?? false),
      ],
    );
  }

  bool _inGrace(Kyc kyc) => !kyc.isPaused && kyc.walletAccess == 'full' && kyc.deadline != null;

  String _open(bool hasCard) => hasCard
      ? 'withdraw, receive money, and use your existing card until it expires'
      : 'withdraw and receive money';

  String _locked(bool hasCard) =>
      'You can only ${_open(hasCard)}. Other services stay locked until we approve your National ID.';

  /// Why staff said no. A paused account still needs to read it.
  Widget _rejection(Kyc kyc) => Text('Your National ID was rejected. ${kyc.reviewNote}'.trim(),
      style: sans(14, 20, 500, SahlColors.of(context).error));

  List<Widget> _form(Kyc kyc, bool hasCard) {
    final c = SahlColors.of(context);
    final isReady = _front != null && _number.text.length == 14 && _name.text.trim().isNotEmpty;
    final isRejected = kyc.status == 'rejected';
    final String? reason;
    if (kyc.isPaused || (isRejected && kyc.walletAccess != 'full')) {
      reason = _locked(hasCard);
    } else if (isRejected) {
      reason = null;
    } else if (_inGrace(kyc) && kyc.status != 'approved') {
      reason = 'Upload by ${cairoDate(kyc.deadline!)} to keep all services.';
    } else {
      reason = 'Upload your National ID to use all services.';
    }
    return [
      if (isRejected) _rejection(kyc),
      if (isRejected && reason != null) const SizedBox(height: 8),
      if (reason != null) Text(reason, style: sans(14, 20, 500, c.secondary)),
      const SizedBox(height: 16),
      _PhotoBox(
        key: const ValueKey('front-photo'),
        title: 'Scan or upload front of ID',
        hint: 'JPEG, PNG or WEBP, up to 5 MB',
        bytes: _front,
        onTap: () => _pick(false),
      ),
      const SizedBox(height: 12),
      _PhotoBox(
        key: const ValueKey('back-photo'),
        title: 'Back of National ID (optional)',
        bytes: _back,
        onTap: () => _pick(true),
      ),
      const SizedBox(height: 16),
      LabeledField(
        label: 'National ID number',
        controller: _number,
        hint: '14 digits',
        isMono: true,
        keyboard: TextInputType.number,
        formatters: [DigitsFormatter()],
        maxLength: 14,
        onChanged: (_) => setState(() => error = ''),
      ),
      const SizedBox(height: 16),
      LabeledField(
        label: 'Full legal name',
        controller: _name,
        hint: 'As shown on your ID',
        maxLength: 100,
        onChanged: (_) => setState(() => error = ''),
      ),
      ErrorText(error),
      const SizedBox(height: 24),
      AppButton(
        'Submit National ID',
        isBusy: isBusy,
        look: isReady ? ButtonLook.filled : ButtonLook.idle,
        onPressed: isReady
            ? _submit
            : () => setState(() => error = 'Add the front photo, the 14 digits and your legal name.'),
      ),
      if (kDebugMode) Center(child: TextLink('Use a sample ID', onPressed: _useSample)),
      const SizedBox(height: 12),
      Text(
        'Reviewed only by Sahl staff within 24 hours. After submission, only the last 4 digits appear in your app.',
        textAlign: TextAlign.center,
        style: sans(13, 20, 400, c.secondary),
      ),
    ];
  }

  List<Widget> _submitted(Kyc kyc, bool hasCard) {
    final submission = kyc.submission;
    final isPending = kyc.status == 'pending';
    final String message;
    if (kyc.status == 'rejected') {
      message = _locked(hasCard);
    } else if (!isPending) {
      message = 'Your National ID is approved.';
    } else if (_inGrace(kyc)) {
      message = 'All wallet services stay open until ${cairoDate(kyc.deadline!)} while we review your National ID.';
    } else {
      message =
          'While we review your National ID, you can ${_open(hasCard)}. Other services open after approval.';
    }
    return [
      if (kyc.status == 'rejected') ...[_rejection(kyc), const SizedBox(height: 8)],
      // a rejected wallet with full access has nothing locked to list
      if (kyc.status != 'rejected' || kyc.isPaused || kyc.walletAccess != 'full')
        Text(message, style: sans(15, 24, 500)),
      const SizedBox(height: 16),
      if (submission != null) ...[
        DetailRow('National ID number', '••••••••••${submission.last4}', isMono: true),
        const SizedBox(height: 8),
        _PrivatePhoto(key: ValueKey('${submission.id}-front'), submission: submission.id, side: 'front'),
        if (submission.hasBack) ...[
          const SizedBox(height: 12),
          _PrivatePhoto(key: ValueKey('${submission.id}-back'), submission: submission.id, side: 'back'),
        ],
      ],
      if (isPending) ...[
        const SizedBox(height: 16),
        const _Step(title: 'Sent', isDone: true),
        const _Step(title: 'In review', detail: 'Usually within 24 hours', isNow: true),
        const _Step(title: 'Approved'),
      ],
      const SizedBox(height: 24),
      AppButton('Back to Home',
          onPressed: () => Navigator.popUntil(context, (route) => route.isFirst)),
    ];
  }
}

class _PhotoBox extends StatelessWidget {
  const _PhotoBox({super.key, required this.title, this.hint, required this.bytes, required this.onTap});

  final String title;
  final String? hint;
  final Uint8List? bytes;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Panel(
        padding: EdgeInsets.zero,
        child: InkWell(
          onTap: onTap,
          child: bytes != null
              ? AspectRatio(
                  aspectRatio: 1.58,
                  child: Image.memory(bytes!, fit: BoxFit.contain, semanticLabel: '$title, chosen'),
                )
              : Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
                  child: Column(
                    children: [
                      SahlIcon(hint == null ? 'upload' : 'camera', size: 24),
                      const SizedBox(height: 8),
                      Text(title, textAlign: TextAlign.center, style: sans(15, 20, 600)),
                      if (hint != null) Text(hint!, textAlign: TextAlign.center, style: sans(13, 20)),
                    ],
                  ),
                ),
        ),
      );
}

/// An ID photo needs the token, so it is read as bytes and never written to disk.
class _PrivatePhoto extends StatefulWidget {
  const _PrivatePhoto({super.key, required this.submission, required this.side});

  final int submission;
  final String side;

  @override
  State<_PrivatePhoto> createState() => _PrivatePhotoState();
}

class _PrivatePhotoState extends State<_PrivatePhoto> {
  late final Future<Uint8List> _bytes =
      AppScope.read(context).api.kycPhoto(widget.submission, widget.side);

  @override
  Widget build(BuildContext context) => AspectRatio(
        aspectRatio: 1.58,
        child: FutureBuilder<Uint8List>(
          future: _bytes,
          builder: (context, photo) {
            if (photo.hasError) return Center(child: Text('${photo.error}', textAlign: TextAlign.center));
            if (!photo.hasData) return const LoadMessage();
            return ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Image.memory(photo.data!, fit: BoxFit.contain, semanticLabel: 'National ID ${widget.side}'),
            );
          },
        ),
      );
}

class _Step extends StatelessWidget {
  const _Step({required this.title, this.detail, this.isDone = false, this.isNow = false});

  final String title;
  final String? detail;
  final bool isDone, isNow;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 24,
            height: 24,
            child: Center(
              child: isDone
                  ? const SahlIcon('check')
                  : Container(
                      width: 10,
                      height: 10,
                      decoration: BoxDecoration(shape: BoxShape.circle, color: isNow ? c.accent : c.line),
                    ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: sans(15, 24, isNow ? 600 : 400, isNow ? c.ink : c.secondary)),
                if (detail != null) Text(detail!, style: sans(13, 20, 400, c.secondary)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
