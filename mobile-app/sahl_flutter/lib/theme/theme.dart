import 'package:material_ui/material_ui.dart';

import 'colors.dart';

const sansFont = 'Plus Jakarta Sans';
const monoFont = 'JetBrains Mono';

/// Both fonts are variable, so the weight needs the wght axis too.
TextStyle sans(double size, double line, [int weight = 400, Color? color]) => TextStyle(
      fontFamily: sansFont,
      fontSize: size,
      height: line / size,
      fontWeight: _weight(weight),
      fontVariations: [FontVariation('wght', weight.toDouble())],
      letterSpacing: size >= 24 ? -0.02 * size : 0,
      color: color,
    );

TextStyle mono(double size, double line, [int weight = 500, Color? color]) => TextStyle(
      fontFamily: monoFont,
      fontSize: size,
      height: line / size,
      fontWeight: _weight(weight),
      fontVariations: [FontVariation('wght', weight.toDouble())],
      color: color,
    );

FontWeight _weight(int weight) =>
    switch (weight) { 600 => FontWeight.w600, 500 => FontWeight.w500, _ => FontWeight.w400 };

ThemeData sahlTheme(Brightness brightness) {
  final c = brightness == Brightness.light ? SahlColors.light : SahlColors.dark;
  final control = BorderRadius.circular(12);
  OutlineInputBorder border(Color color, [double width = 1]) => OutlineInputBorder(
        borderRadius: control,
        borderSide: BorderSide(color: color, width: width),
      );
  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    scaffoldBackgroundColor: c.page,
    fontFamily: sansFont,
    extensions: [c],
    colorScheme: ColorScheme(
      brightness: brightness,
      primary: c.fill,
      onPrimary: c.onFill,
      secondary: c.secondary,
      onSecondary: c.onFill,
      surface: c.surface,
      onSurface: c.ink,
      outline: c.edge,
      outlineVariant: c.line,
      error: c.error,
      onError: c.surface,
      surfaceTint: Colors.transparent,
    ),
    textTheme: TextTheme(
      bodyLarge: sans(16, 24, 500, c.ink),
      bodyMedium: sans(15, 24, 400, c.ink),
      bodySmall: sans(13, 20, 400, c.secondary),
      titleMedium: sans(17, 24, 600, c.ink),
      titleLarge: sans(19, 28, 600, c.ink),
      headlineSmall: sans(24, 44, 600, c.ink),
      headlineMedium: sans(28, 36, 600, c.ink),
      labelLarge: sans(15, 24, 600, c.ink),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: c.page,
      foregroundColor: c.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: sans(19, 28, 600, c.ink),
      titleSpacing: 0,
    ),
    inputDecorationTheme: InputDecorationThemeData(
      filled: true,
      fillColor: c.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      hintStyle: sans(16, 24, 400, c.muted),
      errorStyle: sans(13, 20, 400, c.error),
      errorMaxLines: 3,
      border: border(c.edge),
      enabledBorder: border(c.edge),
      disabledBorder: border(c.line),
      focusedBorder: border(c.accent, 2),
      errorBorder: border(c.error),
      focusedErrorBorder: border(c.error, 2),
    ),
    textSelectionTheme: TextSelectionThemeData(cursorColor: c.ink),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: c.surface,
      surfaceTintColor: Colors.transparent,
      modalBarrierColor: c.shade,
      elevation: 0,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: c.surface,
      surfaceTintColor: Colors.transparent,
      barrierColor: c.shade,
      elevation: 0,
      titleTextStyle: sans(17, 24, 600, c.ink),
      contentTextStyle: sans(15, 24, 400, c.secondary),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: c.fill,
      contentTextStyle: sans(14, 20, 500, c.onFill),
      behavior: SnackBarBehavior.floating,
      elevation: 0,
      shape: RoundedRectangleBorder(borderRadius: control),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: c.ink),
    splashFactory: NoSplash.splashFactory,
    highlightColor: c.line,
  );
}
