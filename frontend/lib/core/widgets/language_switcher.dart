import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../constants/app_constants.dart';
import '../l10n/locale_provider.dart';
import '../widgets/cateringzy_logo.dart';

/// Compact one-tap bilingual toggle pill (`EN | தமிழ்`) for AppBars & headers.
class LanguageSwitcherPill extends ConsumerWidget {
  final bool darkSurface;

  const LanguageSwitcherPill({super.key, this.darkSurface = false});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isTamil = ref.watch(localeProvider).isTamil;

    return Semantics(
      button: true,
      label: 'Switch app language between English and Tamil',
      child: Material(
        color: darkSurface
            ? AppColors.white.withValues(alpha: 0.14)
            : AppColors.surfaceVariant,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: () => ref.read(localeProvider.notifier).toggleLanguage(),
          child: Container(
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(20),
              border: Border.all(
                color: darkSurface
                    ? AppColors.white.withValues(alpha: 0.25)
                    : AppColors.border,
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                _PillOption(
                  label: 'EN',
                  selected: !isTamil,
                  darkSurface: darkSurface,
                ),
                _PillOption(
                  label: 'தமிழ்',
                  selected: isTamil,
                  darkSurface: darkSurface,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _PillOption extends StatelessWidget {
  final String label;
  final bool selected;
  final bool darkSurface;

  const _PillOption({
    required this.label,
    required this.selected,
    required this.darkSurface,
  });

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: selected ? AppColors.primaryGreen : Colors.transparent,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11.5,
          fontWeight: FontWeight.w800,
          color: selected
              ? AppColors.white
              : (darkSurface ? AppColors.white : AppColors.textMuted),
        ),
      ),
    );
  }
}

/// Interactive "Continue app with English or தமிழ்" card usable on Welcome & Profiles.
class LanguageContinueCard extends ConsumerWidget {
  final bool compact;

  const LanguageContinueCard({super.key, this.compact = false});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isTamil = ref.watch(localeProvider).isTamil;

    return Card(
      child: Padding(
        padding: EdgeInsets.all(compact ? 14 : 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: AppColors.primaryGreenLight,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(
                    Icons.translate_rounded,
                    color: AppColors.primaryGreen,
                    size: 20,
                  ),
                ),
                const SizedBox(width: 10),
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'App Language / பயன்பாட்டு மொழி',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          color: AppColors.textDark,
                        ),
                      ),
                      Text(
                        'Continue with English or தமிழ் anytime',
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _LanguageChoiceButton(
                    title: 'English',
                    subtitle: 'Continue in English',
                    selected: !isTamil,
                    onTap: () => ref.read(localeProvider.notifier).setLanguage('en'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _LanguageChoiceButton(
                    title: 'தமிழ்',
                    subtitle: 'தமிழில் தொடரவும்',
                    selected: isTamil,
                    onTap: () => ref.read(localeProvider.notifier).setLanguage('ta'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _LanguageChoiceButton extends StatelessWidget {
  final String title;
  final String subtitle;
  final bool selected;
  final VoidCallback onTap;

  const _LanguageChoiceButton({
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? AppColors.primaryGreenLight : AppColors.background,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: selected ? AppColors.primaryGreen : AppColors.border,
              width: selected ? 1.8 : 1,
            ),
          ),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w800,
                        color: selected
                            ? AppColors.primaryGreenDark
                            : AppColors.textDark,
                      ),
                    ),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 11,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(
                selected
                    ? Icons.check_circle_rounded
                    : Icons.radio_button_unchecked_rounded,
                size: 19,
                color: selected ? AppColors.primaryGreen : AppColors.textLight,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// First-launch modal prompt: "Continue app with English or தமிழ்"
Future<void> showLanguageContinuationDialog(BuildContext context, WidgetRef ref) async {
  await showModalBottomSheet<void>(
    context: context,
    isDismissible: true,
    isScrollControlled: true,
    backgroundColor: AppColors.white,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (ctx) {
      return SafeArea(
        child: SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 22),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppColors.border,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              const Row(
                children: [
                  CateringzyLogo(size: 46, showShadow: true),
                  SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Choose Your Language',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                            color: AppColors.textDark,
                          ),
                        ),
                        SizedBox(height: 2),
                        Text(
                          'உங்கள் விருப்ப மொழியைத் தேர்ந்தெடுக்கவும்',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.primaryGreen,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              _PromptLanguageOption(
                title: 'Continue with English',
                subtitle: 'Use Cateringzy in English (switch anytime)',
                badge: 'EN',
                highlighted: !ref.read(localeProvider).isTamil,
                onTap: () async {
                  await ref.read(localeProvider.notifier).setLanguage('en');
                  if (ctx.mounted) Navigator.of(ctx).pop();
                },
              ),
              const SizedBox(height: 10),
              _PromptLanguageOption(
                title: 'தமிழில் தொடரவும் (Tamil)',
                subtitle: 'கேட்டரிங்ஜி செயலியை தமிழில் பயன்படுத்தவும்',
                badge: 'த',
                highlighted: ref.read(localeProvider).isTamil,
                onTap: () async {
                  await ref.read(localeProvider.notifier).setLanguage('ta');
                  if (ctx.mounted) Navigator.of(ctx).pop();
                },
              ),
            ],
          ),
        ),
        ),
      );
    },
  );
  ref.read(localeProvider.notifier).dismissPrompt();
}

class _PromptLanguageOption extends StatelessWidget {
  final String title;
  final String subtitle;
  final String badge;
  final bool highlighted;
  final VoidCallback onTap;

  const _PromptLanguageOption({
    required this.title,
    required this.subtitle,
    required this.badge,
    this.highlighted = false,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: highlighted ? AppColors.primaryGreenLight : AppColors.background,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: highlighted ? AppColors.primaryGreen : AppColors.border,
              width: highlighted ? 1.6 : 1,
            ),
          ),
          child: Row(
            children: [
              CircleAvatar(
                radius: 20,
                backgroundColor:
                    highlighted ? AppColors.primaryGreen : AppColors.white,
                child: Text(
                  badge,
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    color: highlighted ? AppColors.white : AppColors.primaryGreen,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: AppColors.textDark,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              const Icon(Icons.arrow_forward_ios_rounded,
                  size: 16, color: AppColors.primaryGreen),
            ],
          ),
        ),
      ),
    );
  }
}

