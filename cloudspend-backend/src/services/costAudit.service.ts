import { BillingRecordModel } from '../model/billingRecord.model';
import { resolveAnalysisPeriod } from '../utils/datePeriod';

export type NetworkCostCategory =
  | 'nat_gateway'
  | 'cross_az_transfer'
  | 'cross_region_transfer'
  | 'load_balancer'
  | 'public_ip'
  | 'data_transfer'
  | 'other_network';

export interface NetworkCategoryMeta {
  category: NetworkCostCategory;
  label: string;
  recommendation: string;
  investigationSteps: string[];
}

const CATEGORY_META: Record<NetworkCostCategory, NetworkCategoryMeta> = {
  nat_gateway: {
    category: 'nat_gateway',
    label: 'NAT Gateway',
    recommendation: 'Evaluate whether supported VPC endpoints could reduce NAT processing charges.',
    investigationSteps: [
      'Check if S3, DynamoDB, or container registry traffic is routing through NAT Gateways instead of Gateway/Interface VPC endpoints.',
      'Review high-volume private subnet workloads communicating with public endpoints.',
    ],
  },
  cross_az_transfer: {
    category: 'cross_az_transfer',
    label: 'Cross-AZ Transfer',
    recommendation: 'Review communication between availability zones to see if chatty services can be co-located.',
    investigationSteps: [
      'Inspect multi-AZ database replication, cache, or microservice traffic patterns.',
      'Evaluate topology-aware routing for Kubernetes or load-balanced services.',
    ],
  },
  cross_region_transfer: {
    category: 'cross_region_transfer',
    label: 'Cross-Region Transfer',
    recommendation: 'Review whether communicating resources can be located closer together or cached regionally.',
    investigationSteps: [
      'Identify cross-region replication, backup copies, or API calls between distant regions.',
      'Evaluate edge caching or regional read replicas where appropriate.',
    ],
  },
  load_balancer: {
    category: 'load_balancer',
    label: 'Load Balancer',
    recommendation: 'Review whether load balancer consolidation or LCU optimization is appropriate.',
    investigationSteps: [
      'Check for multiple low-traffic ALBs/NLBs that could share host/path-based routing rules.',
      'Inspect LCU drivers (new connections, active connections, processed bytes, rule evaluations).',
    ],
  },
  public_ip: {
    category: 'public_ip',
    label: 'Public IP',
    recommendation: 'Review whether allocated public IPv4 or Elastic IP addresses are necessary.',
    investigationSteps: [
      'Audit public IPv4 addresses attached to dev/test instances or unassociated Elastic IPs.',
      'Consider private subnets with bastion/SSM or IPv6 where supported.',
    ],
  },
  data_transfer: {
    category: 'data_transfer',
    label: 'Data Transfer',
    recommendation: 'Review caching, compression, and unnecessary outbound or inter-service transfers.',
    investigationSteps: [
      'Check CDN/CloudFront cache hit ratios and response compression settings.',
      'Verify large data exports or uncached API payloads leaving the cloud provider.',
    ],
  },
  other_network: {
    category: 'other_network',
    label: 'Other Network Charges',
    recommendation: 'Review core networking components (VPC, VPN, Transit Gateway, DNS) for optimization opportunities.',
    investigationSteps: [
      'Audit idle VPN connections, Transit Gateway attachments, or unused private links.',
      'Verify DNS query volume and routing architecture.',
    ],
  },
};

/**
 * Deterministic single-category classifier.
 * More specific rules execute before generic rules so each record belongs to at most one category.
 */
export function classifyNetworkCharge(record: {
  service?: string;
  usageType?: string;
  chargeDescription?: string;
  resourceId?: string;
}): NetworkCostCategory | null {
  const service = (record.service || '').toLowerCase();
  const usageType = (record.usageType || '').toLowerCase();
  const desc = (record.chargeDescription || '').toLowerCase();
  const resource = (record.resourceId || '').toLowerCase();
  const combined = `${service} ${usageType} ${desc} ${resource}`;

  // 1. NAT Gateway (most specific)
  if (/nat\s*gateway|natgateway|natgatetal|\/nat-[a-z0-9]+/i.test(combined)) {
    return 'nat_gateway';
  }

  // 2. Explicit Cross-AZ Transfer
  if (
    /inter-az|cross-az|inter\s+availability\s+zone|between\s+availability\s+zones|different\s+availability\s+zone/i.test(
      combined
    )
  ) {
    return 'cross_az_transfer';
  }

  // 3. Explicit Cross-Region Transfer
  if (
    /inter-region|cross-region|data\s+transfer\s+from\s+.+\s+to\s+|data\s+transfer\s+out\s+to|data\s+transfer\s+in\s+from/i.test(
      combined
    )
  ) {
    return 'cross_region_transfer';
  }

  // 4. Load Balancer
  if (
    /load\s*balanc|elastic\s+load\s+balancing|\belb\b|\balb\b|\bnlb\b|lcu-hours/i.test(combined)
  ) {
    return 'load_balancer';
  }

  // 5. Public IP
  if (/public\s*ipv4|elastic\s*ip|public\s*ip\b/i.test(combined)) {
    return 'public_ip';
  }

  // 6. Generic Data Transfer / Bandwidth / Egress
  if (/data\s*transfer|datatransfer|bandwidth|egress|cloudfront|content\s+delivery/i.test(combined)) {
    return 'data_transfer';
  }

  // 7. Other explicit networking services/charges
  if (
    /transit\s*gateway|direct\s*connect|virtual\s*private\s*cloud|\bvpc\b|\bvpn\b|route\s*53|virtual\s*network/i.test(
      combined
    )
  ) {
    return 'other_network';
  }

  return null;
}

export interface CostAuditQuery {
  startDate?: string;
  endDate?: string;
  currency?: string;
  provider?: string;
  project?: string;
  environment?: string;
}

export interface CostAuditCategoryFinding {
  category: NetworkCostCategory;
  label: string;
  cost: number;
  recordCount: number;
  percentageOfTotalSpend: number | null;
  recommendation: string;
  investigationSteps: string[];
  topResources: Array<{ resourceId: string; cost: number; recordCount: number }>;
  services: string[];
  regions: string[];
  chargeDescriptions: string[];
  supportingRecords: Array<{
    id: string;
    usageDate: string;
    service: string;
    resourceId: string;
    region: string;
    project: string;
    environment: string;
    cost: number;
    currency: string;
    chargeDescription: string;
  }>;
}

export interface CostAuditResult {
  hasData: boolean;
  currency: string | null;
  availableCurrencies: string[];
  period: { from: string; to: string } | null;
  calculationBasis: string;
  summary: {
    totalSpend: number;
    positiveTotalSpend: number;
    creditsTotal: number;
    creditRecordCount: number;
    networkSpend: number;
    nonNetworkSpend: number;
    networkSpendPercentage: number | null;
    categoriesDetected: number;
  };
  categories: CostAuditCategoryFinding[];
}

function round4(n: number): number {
  return Number(n.toFixed(4));
}

export async function getCostAuditForUser(
  userId: string,
  query: CostAuditQuery
): Promise<CostAuditResult> {
  const period = await resolveAnalysisPeriod(userId, query.startDate, query.endDate);
  if (!period) {
    return {
      hasData: false,
      currency: null,
      availableCurrencies: [],
      period: null,
      calculationBasis: 'Positive billed charges (cost > 0); credits/adjustments tracked separately.',
      summary: {
        totalSpend: 0,
        positiveTotalSpend: 0,
        creditsTotal: 0,
        creditRecordCount: 0,
        networkSpend: 0,
        nonNetworkSpend: 0,
        networkSpendPercentage: null,
        categoriesDetected: 0,
      },
      categories: [],
    };
  }

  const baseFilter: Record<string, unknown> = {
    userId,
    usageDate: { $gte: period.from, $lte: period.to },
  };
  if (query.provider) baseFilter.provider = query.provider;
  if (query.project) baseFilter.project = query.project;
  if (query.environment) baseFilter.environment = query.environment;

  const currencyAgg = await BillingRecordModel.aggregate<{ _id: string; count: number }>([
    { $match: baseFilter },
    { $group: { _id: '$currency', count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
  ]);

  const availableCurrencies = currencyAgg.map((c) => c._id);
  const requestedCurr = query.currency?.toUpperCase();
  const activeCurrency =
    (requestedCurr && availableCurrencies.includes(requestedCurr)
      ? requestedCurr
      : availableCurrencies[0]) || null;

  if (!activeCurrency) {
    return {
      hasData: false,
      currency: null,
      availableCurrencies: [],
      period: { from: period.from.toISOString(), to: period.to.toISOString() },
      calculationBasis: 'Positive billed charges (cost > 0); credits/adjustments tracked separately.',
      summary: {
        totalSpend: 0,
        positiveTotalSpend: 0,
        creditsTotal: 0,
        creditRecordCount: 0,
        networkSpend: 0,
        nonNetworkSpend: 0,
        networkSpendPercentage: null,
        categoriesDetected: 0,
      },
      categories: [],
    };
  }

  const records = await BillingRecordModel.find({
    ...baseFilter,
    currency: activeCurrency,
  })
    .select(
      'usageDate service usageType chargeDescription resourceId region project environment cost currency'
    )
    .lean();

  let totalSpend = 0;
  let positiveTotalSpend = 0;
  let creditsTotal = 0;
  let creditRecordCount = 0;
  let networkSpend = 0;

  interface Bucket {
    cost: number;
    recordCount: number;
    resources: Map<string, { cost: number; recordCount: number }>;
    services: Set<string>;
    regions: Set<string>;
    descriptions: Set<string>;
    records: CostAuditCategoryFinding['supportingRecords'];
  }

  const buckets = new Map<NetworkCostCategory, Bucket>();

  for (const r of records) {
    totalSpend += r.cost;
    if (r.cost < 0) {
      creditsTotal += r.cost;
      creditRecordCount += 1;
      continue;
    }

    positiveTotalSpend += r.cost;
    const category = classifyNetworkCharge({
      service: r.service,
      usageType: r.usageType,
      chargeDescription: r.chargeDescription,
      resourceId: r.resourceId,
    });

    if (!category) continue;

    networkSpend += r.cost;
    let bucket = buckets.get(category);
    if (!bucket) {
      bucket = {
        cost: 0,
        recordCount: 0,
        resources: new Map(),
        services: new Set(),
        regions: new Set(),
        descriptions: new Set(),
        records: [],
      };
      buckets.set(category, bucket);
    }

    bucket.cost += r.cost;
    bucket.recordCount += 1;

    const resKey = r.resourceId?.trim() || 'Unknown Resource';
    const existingRes = bucket.resources.get(resKey) || { cost: 0, recordCount: 0 };
    existingRes.cost += r.cost;
    existingRes.recordCount += 1;
    bucket.resources.set(resKey, existingRes);

    if (r.service) bucket.services.add(r.service);
    if (r.region) bucket.regions.add(r.region);
    if (r.chargeDescription) bucket.descriptions.add(r.chargeDescription);

    bucket.records.push({
      id: r._id.toString(),
      usageDate: new Date(r.usageDate).toISOString(),
      service: r.service,
      resourceId: resKey,
      region: r.region,
      project: r.project,
      environment: r.environment,
      cost: round4(r.cost),
      currency: r.currency,
      chargeDescription: r.chargeDescription,
    });
  }

  const categories: CostAuditCategoryFinding[] = Array.from(buckets.entries())
    .map(([category, bucket]) => {
      const meta = CATEGORY_META[category];
      const sortedResources = Array.from(bucket.resources.entries())
        .map(([resourceId, stats]) => ({
          resourceId,
          cost: round4(stats.cost),
          recordCount: stats.recordCount,
        }))
        .sort((a, b) => b.cost - a.cost)
        .slice(0, 5);

      const sortedRecords = [...bucket.records].sort((a, b) => b.cost - a.cost).slice(0, 15);

      return {
        category,
        label: meta.label,
        cost: round4(bucket.cost),
        recordCount: bucket.recordCount,
        percentageOfTotalSpend:
          positiveTotalSpend > 0
            ? Number(((bucket.cost / positiveTotalSpend) * 100).toFixed(2))
            : null,
        recommendation: meta.recommendation,
        investigationSteps: meta.investigationSteps,
        topResources: sortedResources,
        services: Array.from(bucket.services),
        regions: Array.from(bucket.regions),
        chargeDescriptions: Array.from(bucket.descriptions).slice(0, 8),
        supportingRecords: sortedRecords,
      };
    })
    .sort((a, b) => b.cost - a.cost);

  return {
    hasData: records.length > 0,
    currency: activeCurrency,
    availableCurrencies,
    period: { from: period.from.toISOString(), to: period.to.toISOString() },
    calculationBasis: 'Positive billed charges (cost > 0); credits/adjustments tracked separately.',
    summary: {
      totalSpend: round4(totalSpend),
      positiveTotalSpend: round4(positiveTotalSpend),
      creditsTotal: round4(creditsTotal),
      creditRecordCount,
      networkSpend: round4(networkSpend),
      nonNetworkSpend: round4(Math.max(0, positiveTotalSpend - networkSpend)),
      networkSpendPercentage:
        positiveTotalSpend > 0
          ? Number(((networkSpend / positiveTotalSpend) * 100).toFixed(2))
          : null,
      categoriesDetected: categories.length,
    },
    categories,
  };
}
