import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { PessoasRepository } from "@/lib/pessoas/repository";
import { generateCienciaHash } from "@/lib/security/hash";
import { getRequestIp, maskIp } from "@/lib/security/requestIp";
import { logAuditEvent } from "@/lib/audit/log";

export async function POST(req: NextRequest) {
  try {
    let user;
    try {
      user = await requireAuth();
    } catch {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
    }

    const tenantId = user.tenantId;
    const usuarioId = user.id;

    const { comunicadoId, comunicadoHash, scrollPercent } = await req.json();

    if (!comunicadoId || !comunicadoHash || scrollPercent < 90) {
      return NextResponse.json(
        { error: "Dados inválidos ou scroll insuficiente" },
        { status: 400 }
      );
    }

    // Valida se o comunicado existe no tenant e o usuário tem acesso (sem fallback — previne forja de comprovantes)
    const comunicado = await PessoasRepository.getComunicadoById(
      tenantId,
      comunicadoId,
      usuarioId,
      user.role
    );
    if (!comunicado) {
      return NextResponse.json(
        { error: "Comunicado não encontrado ou sem permissão de acesso." },
        { status: 404 }
      );
    }

    // Verifica se o usuário já possui ciência registrada para este comunicado (idempotência)
    const cienciaExistente = await prisma.fiorixComunicadoCiencia.findUnique({
      where: {
        tenantId_comunicadoId_usuarioId: {
          tenantId,
          comunicadoId,
          usuarioId,
        },
      },
    });

    if (cienciaExistente) {
      return NextResponse.json({
        success: true,
        alreadyRegistered: true,
        comprovanteHash: cienciaExistente.comprovanteHash,
        qrCodeUrl: cienciaExistente.qrCodeUrl,
        timestamp: cienciaExistente.dataCiencia?.toISOString() || cienciaExistente.createdAt.toISOString(),
        ipMascarado: maskIp(cienciaExistente.ip || ""),
      });
    }

    // Gera o comprovante hash server-side
    const ip = getRequestIp(req);
    const userAgent = req.headers.get("user-agent") || "unknown";
    const timestamp = new Date().toISOString();

    const comprovanteHash = generateCienciaHash({
      comunicadoId,
      usuarioId,
      timestamp,
      comunicadoHash,
      ip,
      userAgent,
    });

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://fiorix-omega.vercel.app";
    const qrCodeUrl = `${appUrl}/verifica/${comprovanteHash}`;
    
    await PessoasRepository.registerCiencia({
      tenantId,
      comunicadoId,
      usuarioId,
      ip,
      userAgent,
      scrollPercent,
      comunicadoHash,
      comprovanteHash,
      qrCodeUrl,
    });

    // Registra log de auditoria
    await logAuditEvent({
      tenantId,
      usuarioId,
      tipo: "comunicado_ciencia",
      recursoId: comunicadoId,
      ip,
      userAgent,
      metadata: { comprovanteHash },
    });

    return NextResponse.json({
      success: true,
      comprovanteHash,
      qrCodeUrl,
      timestamp,
      ipMascarado: maskIp(ip),
    });
  } catch (error: unknown) {
    console.error("Erro ao registrar ciência:", error);
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}
