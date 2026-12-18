import 'package:flutter/material.dart';
import '../constants/app_constants.dart';

class CateringzyLogo extends StatelessWidget {
  final double size;
  final bool showShadow;

  const CateringzyLogo({
    super.key,
    this.size = 96,
    this.showShadow = false,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: showShadow
          ? BoxDecoration(
              shape: BoxShape.circle,
              boxShadow: [
                BoxShadow(
                  color: AppColors.primaryGreen.withValues(alpha: 0.14),
                  blurRadius: 18,
                  offset: const Offset(0, 6),
                ),
              ],
            )
          : null,
      child: Image.asset(
        AppConstants.logoAsset,
        width: size,
        height: size,
        fit: BoxFit.contain,
      ),
    );
  }
}

