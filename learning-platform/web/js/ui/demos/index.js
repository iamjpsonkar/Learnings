import { sortingDemo } from './sorting.js';
import { binarySearchDemo } from './binary-search.js';
import { tokenBucketDemo } from './token-bucket.js';
import { lruDemo } from './lru-cache.js';
import { loadBalancerDemo } from './load-balancer.js';
import { cidrDemo } from './cidr.js';
import { dpGridDemo } from './dp-grid.js';
import { reconcileDemo } from './reconcile-loop.js';

const DEMOS = {
  sorting: { title: 'Sorting visualizer', render: sortingDemo },
  'binary-search': { title: 'Binary search stepper', render: binarySearchDemo },
  'token-bucket': { title: 'Token-bucket rate limiter', render: tokenBucketDemo },
  'lru-cache': { title: 'LRU cache simulator', render: lruDemo },
  'load-balancer': { title: 'Load-balancing algorithms', render: loadBalancerDemo },
  cidr: { title: 'CIDR / subnet calculator', render: cidrDemo },
  'dp-grid': { title: 'Dynamic-programming table', render: dpGridDemo },
  'reconcile-loop': { title: 'Controller reconciliation loop', render: reconcileDemo },
};

export const DEMO_IDS = Object.keys(DEMOS);
export const getDemo = (id) => DEMOS[id] || null;
