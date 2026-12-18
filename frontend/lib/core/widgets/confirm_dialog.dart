import 'package:flutter/material.dart';
import '../constants/app_constants.dart';
import '../l10n/app_l10n.dart';
import '../utils/validators.dart';
import 'app_text_field.dart';

Future<bool> showConfirmDialog(
  BuildContext context, {
  required String title,
  required String message,
  String? confirmLabel,
  String? cancelLabel,
  bool isDestructive = false,
}) async {
  final effectiveConfirm = confirmLabel ?? context.tr('Confirm', 'உறுதி செய்');
  final effectiveCancel = cancelLabel ?? context.tr('Cancel', 'ரத்து செய்');
  final res = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      content: Text(message, style: const TextStyle(color: AppColors.textMuted)),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(ctx).pop(false),
          child: Text(effectiveCancel),
        ),
        ElevatedButton(
          onPressed: () => Navigator.of(ctx).pop(true),
          style: ElevatedButton.styleFrom(
            minimumSize: const Size(100, 42),
            backgroundColor: isDestructive ? AppColors.error : AppColors.primaryGreen,
          ),
          child: Text(effectiveConfirm),
        ),
      ],
    ),
  );
  return res ?? false;
}

Future<String?> showReasonDialog(
  BuildContext context, {
  required String title,
  required String hint,
  String? confirmLabel,
  bool requiredReason = true,
}) async {
  final controller = TextEditingController();
  final formKey = GlobalKey<FormState>();
  final effectiveConfirm = confirmLabel ?? context.tr('Submit', 'சமர்ப்பி');
  final minCharsMsg = context.tr(
    'Please enter at least 5 characters',
    'குறைந்தது 5 எழுத்துகளை உள்ளிடவும்',
  );
  final cancelText = context.tr('Cancel', 'ரத்து செய்');

  final res = await showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      content: Form(
        key: formKey,
        child: TextFormField(
          controller: controller,
          maxLines: 3,
          decoration: InputDecoration(hintText: hint),
          validator: requiredReason
              ? (v) => (v == null || v.trim().length < 5) ? minCharsMsg : null
              : null,
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(ctx).pop(null),
          child: Text(cancelText),
        ),
        ElevatedButton(
          onPressed: () {
            if (formKey.currentState?.validate() ?? false) {
              Navigator.of(ctx).pop(controller.text.trim());
            }
          },
          style: ElevatedButton.styleFrom(
            minimumSize: const Size(100, 42),
            backgroundColor: AppColors.error,
          ),
          child: Text(effectiveConfirm),
        ),
      ],
    ),
  );
  return res;
}

Future<void> showChangePasswordDialog(
  BuildContext context, {
  required Future<void> Function(String currentPassword, String newPassword) onUpdate,
}) async {
  final curCtrl = TextEditingController();
  final newCtrl = TextEditingController();
  final formKey = GlobalKey<FormState>();
  var obscureCur = true;
  var obscureNew = true;

  try {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
          title: Text(
            context.tr('Change Password', 'கடவுச்சொல் மாற்றம்'),
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          content: SingleChildScrollView(
            child: Form(
              key: formKey,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  AppTextField(
                    controller: curCtrl,
                    label: context.tr('Current Password', 'தற்போதைய கடவுச்சொல்'),
                    prefixIcon: Icons.lock_outline_rounded,
                    obscureText: obscureCur,
                    validator: (v) => AppValidators.requiredTr(
                      context,
                      v,
                      'Current password',
                      'தற்போதைய கடவுச்சொல்',
                    ),
                    suffixIcon: IconButton(
                      icon: Icon(
                        obscureCur
                            ? Icons.visibility_off_outlined
                            : Icons.visibility_outlined,
                      ),
                      onPressed: () =>
                          setModalState(() => obscureCur = !obscureCur),
                    ),
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    controller: newCtrl,
                    label: context.tr(
                      'New Password (min 8)',
                      'புதிய கடவுச்சொல் (குறைந்தது 8 எழுத்துகள்)',
                    ),
                    prefixIcon: Icons.lock_reset_rounded,
                    obscureText: obscureNew,
                    validator: (v) => AppValidators.passwordTr(context, v),
                    suffixIcon: IconButton(
                      icon: Icon(
                        obscureNew
                            ? Icons.visibility_off_outlined
                            : Icons.visibility_outlined,
                      ),
                      onPressed: () =>
                          setModalState(() => obscureNew = !obscureNew),
                    ),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(context.tr('Cancel', 'ரத்து செய்')),
            ),
            ElevatedButton(
              onPressed: () {
                if (formKey.currentState?.validate() ?? false) {
                  Navigator.pop(ctx, true);
                }
              },
              style: ElevatedButton.styleFrom(minimumSize: const Size(100, 42)),
              child: Text(context.tr('Update', 'புதுப்பி')),
            ),
          ],
        ),
      ),
    );

    if (ok == true && context.mounted) {
      try {
        await onUpdate(curCtrl.text, newCtrl.text);
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                context.tr('Password updated', 'கடவுச்சொல் மாற்றப்பட்டது'),
              ),
              backgroundColor: AppColors.success,
            ),
          );
        }
      } catch (e) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
          );
        }
      }
    }
  } finally {
    curCtrl.dispose();
    newCtrl.dispose();
  }
}

