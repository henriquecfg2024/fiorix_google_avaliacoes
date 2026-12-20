import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireTenant } from '@/lib/auth-helpers';
import { formatCsvRow } from '@/lib/security/csv-escape';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await requireTenant();
    const tenantId = user.tenantId;
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') || 'csv';

    const reviews = await prisma.review.findMany({
      where: { tenantId },
      include: { response: true },
      orderBy: { publishedAt: 'desc' },
    });

    if (format === 'json') {
      const jsonString = JSON.stringify(reviews, null, 2);
      return new NextResponse(jsonString, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="fiorix-avaliacoes-${tenantId}.json"`,
        },
      });
    }

    // CSV format com sanitização centralizada contra CSV Formula Injection (CWE-1236)
    const csvRows: string[] = [];
    csvRows.push(
      formatCsvRow(
        ['ID', 'Avaliador', 'Nota', 'Comentário', 'Data Publicação', 'Status', 'Resposta'],
        ','
      )
    );

    for (const rev of reviews) {
      csvRows.push(
        formatCsvRow(
          [
            rev.googleId || rev.id,
            rev.reviewerName,
            rev.rating.toString(),
            rev.comment,
            new Date(rev.publishedAt).toISOString(),
            rev.status === 'RESPONDED' ? 'Respondida' : 'Pendente',
            rev.response?.content ?? '',
          ],
          ','
        )
      );
    }

    const csvString = csvRows.join('\n');

    return new NextResponse(csvString, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="fiorix-avaliacoes-${tenantId}.csv"`,
      },
    });
  } catch (error: unknown) {
    console.error('Export Error:', error);
    return NextResponse.json({ error: 'Erro ao exportar avaliações' }, { status: 500 });
  }
}

