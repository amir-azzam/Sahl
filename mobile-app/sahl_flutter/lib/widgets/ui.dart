import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../util/money.dart';
import '../util/phone.dart';
import 'icons.dart';

/// A pushed page with a Back button.
class SahlPage extends StatelessWidget {
  const SahlPage({super.key, required this.title, required this.children, this.actions});

  final String title;
  final List<Widget> children;
  final List<Widget>? actions;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          leading: Navigator.canPop(context)
              ? IconButton(
                  tooltip: 'Back',
                  onPressed: () => Navigator.maybePop(context),
                  icon: const SahlIcon('back'),
                )
              : null,
          titleSpacing: Navigator.canPop(context) ? 0 : 20,
          title: FittedBox(fit: BoxFit.scaleDown, child: Text(title)),
          actions: actions,
        ),
        body: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
          ),
        ),
      );
}

Future<T?> openPage<T>(BuildContext context, Widget page) =>
    Navigator.of(context).push<T>(MaterialPageRoute(builder: (_) => page));

/// Money that becomes dots while amounts are hidden.
class MoneyText extends StatelessWidget {
  const MoneyText(this.piastres,
      {super.key, this.isSigned = false, this.style, this.isMasked = true});

  final int piastres;
  final bool isSigned, isMasked;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) {
    final isHidden = isMasked && AppScope.of(context).privacy.isHidden;
    final c = SahlColors.of(context);
    var look = style ?? sans(15, 20, 600, c.ink);
    if (!isHidden && isSigned && piastres > 0) look = look.copyWith(color: c.credit);
    return Text(
      isHidden ? hiddenMoney : (isSigned ? signedEgp(piastres) : formatEgp(piastres)),
      style: look,
      textAlign: TextAlign.end,
      semanticsLabel: isHidden ? 'Amount hidden' : null,
    );
  }
}

/// label on the left, value flush with the right edge
class DetailRow extends StatelessWidget {
  const DetailRow(this.label, this.value, {super.key, this.isTotal = false, this.isMono = false, this.color});

  final String label, value;
  final bool isTotal, isMono;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final ink = color ?? c.ink;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      // the value takes only its own width, up to 60% of the row. The label gets the rest.
      child: LayoutBuilder(
        builder: (context, row) => Row(
          children: [
            Expanded(
              child: Text(label,
                  style: sans(14, 20, isTotal ? 600 : 400, isTotal ? ink : (color ?? c.secondary))),
            ),
            const SizedBox(width: 12),
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: row.maxWidth * 0.6),
              child: Text(value,
                  textAlign: TextAlign.end,
                  style: isMono
                      ? mono(14, 20, 500, ink)
                      : (isTotal ? sans(24, 32, 600, ink) : sans(15, 20, 500, ink))),
            ),
          ],
        ),
      ),
    );
  }
}

/// Fee rows of a payment. The total has a line above it.
List<Widget> feeRows(int? amount, {String amountLabel = 'Amount', String totalLabel = 'Total from wallet'}) {
  String show(int? value) => value == null ? '–' : formatEgp(value);
  return [
    DetailRow(amountLabel, show(amount)),
    DetailRow('Fee (1%)', show(amount == null ? null : feeOf(amount))),
    const Divider(height: 17),
    DetailRow(totalLabel, show(amount == null ? null : amount + feeOf(amount)), isTotal: true),
  ];
}

class LabeledField extends StatelessWidget {
  const LabeledField({
    super.key,
    required this.label,
    this.controller,
    this.hint,
    this.error,
    this.keyboard,
    this.onChanged,
    this.isSecret = false,
    this.isMono = false,
    this.suffix,
    this.maxLength,
    this.formatters,
    this.readOnly = false,
    this.autofocus = false,
  });

  final String label;
  final TextEditingController? controller;
  final String? hint, error, suffix;
  final TextInputType? keyboard;
  final ValueChanged<String>? onChanged;
  final bool isSecret, isMono, readOnly, autofocus;
  final int? maxLength;
  final List<TextInputFormatter>? formatters;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ExcludeSemantics(child: Text(label, style: sans(14, 20, 500, c.secondary))),
        const SizedBox(height: 6),
        Semantics(
          label: label,
          child: TextField(
            controller: controller,
            readOnly: readOnly,
            autofocus: autofocus,
            keyboardType: keyboard,
            obscureText: isSecret,
            enableSuggestions: false,
            autocorrect: false,
            onChanged: onChanged,
            inputFormatters: [
              ...?formatters,
              if (maxLength != null) LengthLimitingTextInputFormatter(maxLength),
            ],
            style: isMono ? mono(16, 24, 500, c.ink) : sans(16, 24, 500, c.ink),
            decoration: InputDecoration(
              hintText: hint,
              errorText: (error ?? '').isEmpty ? null : error,
              suffixIcon: suffix == null
                  ? null
                  : Padding(
                      padding: const EdgeInsets.only(right: 16),
                      child: Text(suffix!, style: sans(15, 24, 500, c.secondary)),
                    ),
              suffixIconConstraints: const BoxConstraints(),
            ),
          ),
        ),
      ],
    );
  }
}

/// Turns Arabic digits into 0123 and drops everything else.
class DigitsFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final digits = digitsOnly(newValue.text);
    if (digits == newValue.text) return newValue;
    return TextEditingValue(text: digits, selection: TextSelection.collapsed(offset: digits.length));
  }
}

class AmountField extends StatelessWidget {
  const AmountField({super.key, required this.controller, required this.onChanged, this.label = 'Amount', this.error});

  final TextEditingController controller;
  final ValueChanged<String> onChanged;
  final String label;
  final String? error;

  @override
  Widget build(BuildContext context) => LabeledField(
        label: label,
        controller: controller,
        hint: '0.00',
        suffix: 'EGP',
        keyboard: const TextInputType.numberWithOptions(decimal: true),
        maxLength: 13,
        error: error,
        onChanged: onChanged,
      );
}

class PinField extends StatelessWidget {
  const PinField({super.key, required this.controller, this.label = 'Wallet PIN', this.onChanged, this.error, this.autofocus = false});

  final TextEditingController controller;
  final String label;
  final ValueChanged<String>? onChanged;
  final String? error;
  final bool autofocus;

  @override
  Widget build(BuildContext context) => LabeledField(
        label: label,
        controller: controller,
        hint: '4 digits',
        keyboard: TextInputType.number,
        isSecret: true,
        autofocus: autofocus,
        formatters: [DigitsFormatter()],
        maxLength: 4,
        error: error,
        onChanged: onChanged,
      );
}

class ErrorText extends StatelessWidget {
  const ErrorText(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) => text.isEmpty
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Semantics(
            liveRegion: true,
            child: Text(text, style: sans(14, 20, 500, SahlColors.of(context).error)),
          ),
        );
}

class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(16)});

  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    return Material(
      color: c.surface,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: c.line),
      ),
      child: Padding(padding: padding, child: child),
    );
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.title, {super.key, this.end});

  final String title;
  final Widget? end;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 24, bottom: 4),
        child: Row(
          children: [
            Expanded(
              child: Semantics(header: true, child: Text(title, style: Theme.of(context).textTheme.titleMedium)),
            ),
            ?end,
          ],
        ),
      );
}

class Avatar extends StatelessWidget {
  const Avatar({super.key, this.name = '', this.icon});

  final String name;
  final String? icon;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    return ExcludeSemantics(
      child: Container(
        width: 40,
        height: 40,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: c.raised, shape: BoxShape.circle),
        child: icon != null
            ? SahlIcon(icon!, color: c.secondary)
            : Text(initials(name), textScaler: TextScaler.noScaling, style: sans(13, 16, 600, c.secondary)),
      ),
    );
  }
}

/// One row of a list: picture, two lines, and something at the end.
class ListRow extends StatelessWidget {
  const ListRow({
    super.key,
    required this.title,
    this.subtitle,
    this.leading,
    this.end,
    this.onTap,
    this.isMonoSubtitle = false,
    this.titleColor,
  });

  final String title;
  final String? subtitle;
  final Widget? leading, end;
  final VoidCallback? onTap;
  final bool isMonoSubtitle;
  final Color? titleColor;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(
            children: [
              if (leading != null) ...[leading!, const SizedBox(width: 12)],
              Expanded(
                flex: 3,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: sans(15, 20, 600, titleColor ?? c.ink)),
                    if (subtitle != null)
                      Text(subtitle!,
                          style: isMonoSubtitle ? mono(13, 20, 500, c.muted) : sans(13, 20, 400, c.muted)),
                  ],
                ),
              ),
              if (end != null) ...[
                const SizedBox(width: 8),
                Flexible(flex: 2, child: Align(alignment: Alignment.centerRight, child: end)),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// A two or three way choice.
class Segmented extends StatelessWidget {
  const Segmented({super.key, required this.options, required this.selected, required this.onSelected});

  final List<String> options;
  final String selected;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: c.raised, borderRadius: BorderRadius.circular(16)),
      child: Row(
        children: [
          for (final option in options)
            Expanded(
              child: Semantics(
                selected: option == selected,
                child: TextButton(
                  onPressed: () => onSelected(option),
                  style: TextButton.styleFrom(
                    minimumSize: const Size(44, 44),
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    backgroundColor: option == selected
                        ? (isDark ? const Color(0xFF34343B) : c.surface)
                        : Colors.transparent,
                    foregroundColor: option == selected ? c.ink : c.secondary,
                  ),
                  child: Text(option, textAlign: TextAlign.center, style: sans(14, 20, 600)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Loading, or an error with a way to try again.
class LoadMessage extends StatelessWidget {
  const LoadMessage({super.key, this.error = '', this.onRetry});

  final String error;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 32),
        child: error.isEmpty
            ? const Center(child: CircularProgressIndicator(semanticsLabel: 'Loading'))
            : Column(
                children: [
                  Text(error, textAlign: TextAlign.center),
                  if (onRetry != null)
                    TextButton(onPressed: onRetry, child: Text('Try again', style: sans(15, 24, 600, SahlColors.of(context).ink))),
                ],
              ),
      );
}

/// A yes or no question before something that can't be undone.
Future<bool> confirmAction(BuildContext context,
    {required String title, required String text, required String button, bool isDanger = false}) async {
  final c = SahlColors.of(context);
  final answer = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      scrollable: true,
      title: Text(title),
      content: Text(text),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context, false),
          child: Text('Back', style: sans(15, 24, 600, c.ink)),
        ),
        TextButton(
          onPressed: () => Navigator.pop(context, true),
          style: TextButton.styleFrom(
            backgroundColor: isDanger ? SahlColors.danger : c.fill,
            foregroundColor: isDanger ? Colors.white : c.onFill,
          ),
          child: Text(button, style: sans(15, 24, 600)),
        ),
      ],
    ),
  );
  return answer ?? false;
}
