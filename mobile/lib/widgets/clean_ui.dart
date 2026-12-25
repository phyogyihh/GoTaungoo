import 'package:flutter/material.dart';
import '../core/app_state.dart';

const Color kPrimaryBlue = Color(0xFF059669);
const Color kSoftBlue = Color(0xFFECFDF5);
const Color kSoftBlueDark = Color(0xFF064E3B);

Color cardBg(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark ? const Color(0xFF1E293B) : Colors.white;

Color cardBorder(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark ? const Color(0xFF334155) : const Color(0xFFE8EDF3);

Color softIconBg(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark ? kSoftBlueDark : kSoftBlue;

Color subtleText(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

Widget cleanCard(BuildContext context, {required Widget child, EdgeInsets? padding}) {
  return Container(
    padding: padding ?? const EdgeInsets.all(18),
    decoration: BoxDecoration(
      color: cardBg(context),
      borderRadius: BorderRadius.circular(24),
      border: Border.all(color: cardBorder(context), width: 1),
      boxShadow: Theme.of(context).brightness == Brightness.dark
          ? null
          : [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.03),
                blurRadius: 14,
                offset: const Offset(0, 4),
              ),
            ],
    ),
    child: child,
  );
}

Widget softIconTile(BuildContext context, IconData icon, {Color? color}) {
  return Container(
    width: 38,
    height: 38,
    decoration: BoxDecoration(
      color: softIconBg(context),
      borderRadius: BorderRadius.circular(12),
    ),
    child: Icon(icon, color: color ?? kPrimaryBlue, size: 20),
  );
}

Widget pillPrimaryButton({
  required String label,
  required VoidCallback? onPressed,
  bool loading = false,
  IconData? icon,
  Color color = kPrimaryBlue,
}) {
  return FilledButton(
    onPressed: loading ? null : onPressed,
    style: FilledButton.styleFrom(
      backgroundColor: color,
      foregroundColor: Colors.white,
      padding: const EdgeInsets.symmetric(vertical: 15, horizontal: 20),
      shape: const StadiumBorder(),
      elevation: 0,
    ),
    child: loading
        ? const SizedBox(
            height: 20,
            width: 20,
            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
          )
        : Row(
            mainAxisAlignment: MainAxisAlignment.center,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 18),
                const SizedBox(width: 8),
              ],
              Text(label, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            ],
          ),
  );
}

/// Clean Settings Card matching the reference screenshot:
/// Dark mode switch + Segmented [ EN | ✓ MM ] language toggle
Widget settingsPreferenceCard(BuildContext context, AppState s) {
  final isDark = Theme.of(context).brightness == Brightness.dark;
  return cleanCard(
    context,
    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
    child: Column(
      children: [
        // Dark mode row
        Row(
          children: [
            softIconTile(context, Icons.nightlight_round),
            const SizedBox(width: 14),
            const Expanded(
              child: Text('Dark mode', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            ),
            Switch(
              value: s.darkMode,
              activeThumbColor: Colors.white,
              activeTrackColor: kPrimaryBlue,
              onChanged: (v) => s.setDarkMode(v),
            ),
          ],
        ),
        Divider(height: 20, color: cardBorder(context)),
        // Language row with segmented [ EN | ✓ MM ]
        Row(
          children: [
            softIconTile(context, Icons.translate_rounded),
            const SizedBox(width: 14),
            Expanded(
              child: Text(
                s.lang == 'my' ? 'ဘာသာစကား' : 'Language',
                style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              ),
            ),
            Container(
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF0F172A) : Colors.white,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: cardBorder(context)),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  _langSeg(context, label: 'EN', active: s.lang == 'en', onTap: () => s.setLang('en')),
                  _langSeg(context, label: 'MM', active: s.lang == 'my', onTap: () => s.setLang('my')),
                ],
              ),
            ),
          ],
        ),
      ],
    ),
  );
}

Widget _langSeg(BuildContext context, {required String label, required bool active, required VoidCallback onTap}) {
  return InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(999),
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
      decoration: BoxDecoration(
        color: active ? softIconBg(context) : Colors.transparent,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (active) ...[
            const Icon(Icons.check, size: 14, color: kPrimaryBlue),
            const SizedBox(width: 4),
          ],
          Text(
            label,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w700,
              color: active ? kPrimaryBlue : subtleText(context),
            ),
          ),
        ],
      ),
    ),
  );
}

/// Minimalist Bottom Bar matching reference screenshot: clean icons with soft blue pill indicator
Widget cleanBottomNav({
  required BuildContext context,
  required int currentIndex,
  required ValueChanged<int> onTap,
  required List<CleanNavItem> items,
}) {
  return Container(
    decoration: BoxDecoration(
      color: cardBg(context),
      border: Border(top: BorderSide(color: cardBorder(context), width: 1)),
    ),
    child: SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceAround,
          children: List.generate(items.length, (i) {
            final item = items[i];
            final active = i == currentIndex;
            return InkWell(
              onTap: () => onTap(i),
              borderRadius: BorderRadius.circular(999),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 9),
                decoration: BoxDecoration(
                  color: active ? softIconBg(context) : Colors.transparent,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Badge(
                  isLabelVisible: item.badgeCount > 0,
                  label: Text('${item.badgeCount}'),
                  child: Icon(
                    item.icon,
                    size: 24,
                    color: active ? kPrimaryBlue : subtleText(context),
                  ),
                ),
              ),
            );
          }),
        ),
      ),
    ),
  );
}

class CleanNavItem {
  final IconData icon;
  final int badgeCount;
  const CleanNavItem(this.icon, {this.badgeCount = 0});
}
