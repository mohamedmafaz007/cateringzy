import 'package:flutter/material.dart';
import '../constants/app_constants.dart';
import '../l10n/app_l10n.dart';

class StatusBadge extends StatelessWidget {
  final String status;

  const StatusBadge({super.key, required this.status});

  @override
  Widget build(BuildContext context) {
    final normalized = status.toUpperCase();
    final _BadgeStyle style = switch (normalized) {
      'PUBLISHED' || 'ACCEPTED' || 'PRESENT' || 'ACTIVE' => const _BadgeStyle(
          bg: AppColors.successLight,
          fg: AppColors.success,
        ),
      'PENDING' || 'PAUSED' || 'UNMARKED' || 'ONGOING' => const _BadgeStyle(
          bg: AppColors.warningLight,
          fg: AppColors.warning,
        ),
      'REJECTED' || 'CANCELLED' || 'ABSENT' || 'SUSPENDED' || 'WITHDRAWN' =>
        const _BadgeStyle(
          bg: AppColors.errorLight,
          fg: AppColors.error,
        ),
      'COMPLETED' => const _BadgeStyle(
          bg: AppColors.infoLight,
          fg: AppColors.info,
        ),
      _ => const _BadgeStyle(
          bg: AppColors.surfaceVariant,
          fg: AppColors.textMuted,
        ),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: style.bg,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        context.l10n.status(normalized),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          color: style.fg,
          fontSize: 11,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.3,
        ),
      ),
    );
  }
}

class _BadgeStyle {
  final Color bg;
  final Color fg;
  const _BadgeStyle({required this.bg, required this.fg});
}

