import { ALL_NAV_CATALOG_ITEMS } from '@/lib/nav-permissions/catalog';

export interface BreadcrumbCrumb {
  label: string;
  href?: string;
}

export interface ResolvedBreadcrumb {
  groupLabel: string;
  groupHref?: string;
  itemLabel: string;
  itemHref: string;
  trail: BreadcrumbCrumb[];
}

const NAVIGABLE_ITEMS_BY_PREFIX = ALL_NAV_CATALOG_ITEMS.filter(
  (item) => !item.isCapabilityOnly && !item.href.includes('#')
)
  .slice()
  .sort((a, b) => {
    const baseA = a.href.split('?')[0].replace(/\/+$/, '') || '/';
    const baseB = b.href.split('?')[0].replace(/\/+$/, '') || '/';
    return baseB.length - baseA.length;
  });

function formatSubrouteSegment(segment: string): string {
  const decoded = decodeURIComponent(segment).replace(/[-_]+/g, ' ').trim();
  if (!decoded) return 'Detalhes';
  return decoded.replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Resolve breadcrumb automático a partir do catálogo único de navegação.
 */
export function resolveNavigationBreadcrumb(pathname: string | null | undefined): ResolvedBreadcrumb {
  const raw = String(pathname || '/').trim();
  const clean = raw.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';

  if (clean === '/minha-conta' || clean === '/meu-perfil') {
    return {
      groupLabel: 'CONTA',
      itemLabel: 'Minha Conta',
      itemHref: '/minha-conta',
      trail: [{ label: 'CONTA' }, { label: 'Minha Conta', href: '/minha-conta' }],
    };
  }

  if (clean === '/pendencias') {
    return {
      groupLabel: 'CONTA',
      itemLabel: 'Central de Pendências',
      itemHref: '/pendencias',
      trail: [{ label: 'CONTA' }, { label: 'Central de Pendências', href: '/pendencias' }],
    };
  }

  if (clean === '/sistema/infraestrutura') {
    return {
      groupLabel: 'SISTEMA & TECNOLOGIA',
      itemLabel: 'Central de Infraestrutura',
      itemHref: '/sistema/infraestrutura',
      trail: [
        { label: 'SISTEMA & TECNOLOGIA' },
        { label: 'Central de Infraestrutura', href: '/sistema/infraestrutura' },
      ],
    };
  }

  if (
    clean === '/sistema/pessoas' ||
    clean === '/administracao/rh' ||
    clean.startsWith('/administracao/rh/')
  ) {
    return {
      groupLabel: 'RECURSOS HUMANOS',
      itemLabel: 'Painel de RH',
      itemHref: '/sistema/pessoas',
      trail: [{ label: 'RECURSOS HUMANOS' }, { label: 'Painel de RH', href: '/sistema/pessoas' }],
    };
  }

  if (clean === '/instrucoes-trabalho' || clean.startsWith('/instrucoes-trabalho/')) {
    const hasDetail = clean !== '/instrucoes-trabalho';
    return {
      groupLabel: 'MEU ESPAÇO',
      itemLabel: hasDetail ? 'Detalhe da IT' : 'Minha IT',
      itemHref: clean,
      trail: hasDetail
        ? [
            { label: 'MEU ESPAÇO' },
            { label: 'Minha IT', href: '/minha-it' },
            { label: 'Detalhe da IT' },
          ]
        : [{ label: 'MEU ESPAÇO' }, { label: 'Minha IT', href: '/minha-it' }],
    };
  }

  if (clean === '/aprenda-mais/radar') {
    return {
      groupLabel: 'APRENDA MAIS',
      itemLabel: 'Radar Normativo',
      itemHref: '/aprenda-mais/radar',
      trail: [
        { label: 'APRENDA MAIS' },
        { label: 'Aprenda Mais', href: '/aprenda-mais' },
        { label: 'Radar Normativo' },
      ],
    };
  }

  if (clean.startsWith('/aprenda-mais/') && clean !== '/aprenda-mais/gestao') {
    return {
      groupLabel: 'APRENDA MAIS',
      itemLabel: 'Estudo do Tema',
      itemHref: clean,
      trail: [
        { label: 'APRENDA MAIS' },
        { label: 'Aprenda Mais', href: '/aprenda-mais' },
        { label: 'Estudo do Tema' },
      ],
    };
  }

  if (clean.startsWith('/configuracoes/')) {
    const subSegment = clean.slice('/configuracoes/'.length).split('/')[0] || '';
    const subLabel = formatSubrouteSegment(subSegment);
    return {
      groupLabel: 'SISTEMA & TECNOLOGIA',
      itemLabel: subLabel,
      itemHref: clean,
      trail: [
        { label: 'SISTEMA & TECNOLOGIA' },
        { label: 'Configurações', href: '/configuracoes' },
        { label: subLabel },
      ],
    };
  }

  if (clean === '/jornada' || clean.startsWith('/jornada/')) {
    return {
      groupLabel: 'GESTÃO DE PRAZOS',
      itemLabel: 'Jornada',
      itemHref: clean,
      trail: [
        { label: 'GESTÃO DE PRAZOS' },
        { label: 'Rastreio', href: '/trajetoria-titulo' },
        { label: 'Jornada' },
      ],
    };
  }

  if (clean === '/protocolo' || clean.startsWith('/protocolo/')) {
    const seg = clean.slice('/protocolo/'.length).split('/')[0] || '';
    const digits = decodeURIComponent(seg).replace(/\D+/g, '');
    const label = digits ? `Protocolo nº ${digits}` : 'Ficha do Protocolo';
    return {
      groupLabel: 'GESTÃO DE PRAZOS',
      itemLabel: label,
      itemHref: clean,
      trail: [
        { label: 'GESTÃO DE PRAZOS' },
        { label: 'Rastreio', href: '/trajetoria-titulo' },
        { label },
      ],
    };
  }

  if (clean === '/matricula' || clean.startsWith('/matricula/')) {
    const seg = clean.slice('/matricula/'.length).split('/')[0] || '';
    const digits = decodeURIComponent(seg).replace(/\D+/g, '');
    const label = digits ? `Matrícula nº ${digits}` : 'Ficha da Matrícula';
    return {
      groupLabel: 'GESTÃO DOCUMENTAL',
      itemLabel: label,
      itemHref: clean,
      trail: [
        { label: 'GESTÃO DOCUMENTAL' },
        { label: 'Pesquisa Registral', href: '/gestao-documental/pesquisa' },
        { label },
      ],
    };
  }

  const matched = NAVIGABLE_ITEMS_BY_PREFIX.find((item) => {
    const baseHref = item.href.split('?')[0].replace(/\/+$/, '') || '/';
    if (baseHref === '/') return clean === '/';
    return clean === baseHref || clean.startsWith(`${baseHref}/`);
  });

  if (matched) {
    return {
      groupLabel: matched.groupLabel,
      itemLabel: matched.label,
      itemHref: matched.href,
      trail: [{ label: matched.groupLabel }, { label: matched.label, href: matched.href }],
    };
  }

  return {
    groupLabel: 'FIORIX',
    itemLabel: 'Painel',
    itemHref: clean,
    trail: [{ label: 'FIORIX' }, { label: 'Painel' }],
  };
}
