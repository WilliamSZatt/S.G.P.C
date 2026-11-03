import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const periodSchema = z.enum(['today', '7days', 'month', 'quarter']).default('month');

function periodRange(period: z.infer<typeof periodSchema>) {
  const end = new Date();
  const start = new Date(end);
  start.setHours(0, 0, 0, 0);
  if (period === 'today') return { start, end };
  if (period === '7days') start.setDate(start.getDate() - 6);
  if (period === 'month') start.setDate(1);
  if (period === 'quarter') start.setMonth(start.getMonth() - 2, 1);
  return { start, end };
}

function percentage(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Math.round(((current - previous) / previous) * 100);
}

router.use(requireAuth);

router.get('/', async (request, response) => {
  const period = periodSchema.parse(request.query.period);
  const { start, end } = periodRange(period);
  const duration = end.getTime() - start.getTime();
  const previousStart = new Date(start.getTime() - duration);
  const previousEnd = new Date(start.getTime() - 1);
  const storeId = request.auth!.storeId;

  const [sales, previousSales, products] = await prisma.$transaction([
    prisma.sale.findMany({ where: { storeId, createdAt: { gte: start, lte: end } }, orderBy: { createdAt: 'desc' }, take: 1000, include: { client: { select: { name: true } } } }),
    prisma.sale.findMany({ where: { storeId, createdAt: { gte: previousStart, lte: previousEnd } }, select: { total: true, status: true } }),
    prisma.product.findMany({ where: { storeId }, orderBy: { quantity: 'asc' }, take: 100 })
  ]);

  const completed = sales.filter(sale => sale.status === 'COMPLETED');
  const previousCompleted = previousSales.filter(sale => sale.status === 'COMPLETED');
  const revenue = completed.reduce((sum, sale) => sum + sale.total, 0);
  const previousRevenue = previousCompleted.reduce((sum, sale) => sum + sale.total, 0);
  const paymentBreakdown = completed.reduce<Record<string, number>>((breakdown, sale) => {
    breakdown[sale.paymentMethod] = (breakdown[sale.paymentMethod] || 0) + 1;
    return breakdown;
  }, {});

  const buckets = new Map<string, number>();
  completed.map(sale => ({ date: sale.createdAt, amount: sale.total }))
    .forEach(item => {
      const key = period === 'quarter'
        ? item.date.toLocaleDateString('pt-BR', { month: 'short' })
        : item.date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      buckets.set(key, (buckets.get(key) || 0) + item.amount);
    });

  response.json({
    period,
    revenue,
    profit: revenue,
    avgTicket: completed.length ? revenue / completed.length : 0,
    revenueChange: percentage(revenue, previousRevenue),
    profitChange: percentage(revenue, previousRevenue),
    avgTicketChange: percentage(completed.length ? revenue / completed.length : 0, previousCompleted.length ? previousRevenue / previousCompleted.length : 0),
    paymentBreakdown,
    chart: [...buckets].map(([month, total]) => ({ month, revenue: total, profit: total })),
    recentSales: sales.slice(0, 5).map(sale => ({
      id: sale.number,
      client: sale.client?.name || 'Consumidor não informado',
      total: sale.total,
      payment: sale.paymentMethod,
      status: sale.status,
      date: sale.createdAt
    })),
    criticalProducts: products
      .filter(product => product.status === 'ACTIVE' && product.quantity <= 5)
      .slice(0, 5)
      .map(product => ({ name: product.name, sku: product.sku, quantity: product.quantity, minStock: product.minStock, status: product.status.toLowerCase() }))
  });
});

export { router as dashboardRouter };
