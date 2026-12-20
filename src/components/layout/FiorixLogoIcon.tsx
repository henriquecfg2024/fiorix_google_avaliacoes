import React from "react";

interface FiorixLogoIconProps {
  className?: string;
  size?: number | string;
}

import Image from "next/image";

export function FiorixLogoIcon({ className = "w-9 h-9", size }: FiorixLogoIconProps) {
  return (
    <Image
      src="/icon-fiorix.png"
      alt="FIORIX Gestão de Qualidade"
      width={typeof size === "number" ? size : 36}
      height={typeof size === "number" ? size : 36}
      unoptimized
      className={`object-contain select-none shrink-0 ${className}`}
      style={size ? { width: size, height: size } : undefined}
      draggable={false}
    />
  );
}
