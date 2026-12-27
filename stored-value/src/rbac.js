/** 后台多管理员角色与权限（服务端唯一事实来源） */
export const PERMISSIONS = Object.freeze({
  'orders.view': '查看经营概览、订单与会员',
  'orders.confirm': '确认线下转账到账并入账',
  'orders.cancel': '取消待支付订单',
  'members.debit': '登记到店消费扣款',
  'orders.refund': '办理储值订单退款',
  'ledger.reverse': '撤销已入账流水／误确认入账',
  'reconciliation.export': '查看对账中心并导出对账文件',
  'admins.manage': '新增、编辑、停用管理员与重置密码',
  'audit.view': '查看后台操作日志',
  'members.credit': '【至尊专属】后台直接为会员充值金额',
  'members.blacklist': '【至尊专属】拉黑／解除拉黑手机号并原路退回余额',
  'cards.delete_hidden': '【至尊专属】删除藏境卡、释放席位并顺位前移后续编号，同时将储值金额归零'
});

const BASE_PERMISSIONS = Object.freeze(['orders.view', 'orders.confirm', 'orders.cancel', 'members.debit', 'orders.refund', 'ledger.reverse', 'reconciliation.export', 'admins.manage', 'audit.view']);
export const SUPREME_ROLE = 'supreme';

export const ROLES = Object.freeze({
  supreme: Object.freeze({
    label: '至尊主理人',
    description: '最高权限：拥有全部后台能力，另可后台充值、拉黑手机号并原路退款、删除藏境卡、释放席位并顺位前移后续编号、清零余额',
    permissions: Object.freeze(Object.keys(PERMISSIONS))
  }),
  superadmin: Object.freeze({
    label: '超级管理员',
    description: '拥有常规全部权限：核销、扣款、退款、撤销、对账导出、管理员与权限管理；不含至尊专属充值/拉黑/删卡权限',
    permissions: BASE_PERMISSIONS
  }),
  cashier: Object.freeze({
    label: '收银员',
    description: '负责日常收款：确认线下到账、取消待支付订单、登记到店消费扣款；不能退款、撤销、导出、充值或管理账号',
    permissions: Object.freeze(['orders.view', 'orders.confirm', 'orders.cancel', 'members.debit'])
  }),
  finance: Object.freeze({
    label: '财务专员',
    description: '负责资金与对账：办理退款、撤销差错流水、查看并导出对账报表；不能核销到账、登记扣款或后台充值',
    permissions: Object.freeze(['orders.view', 'orders.refund', 'ledger.reverse', 'reconciliation.export', 'audit.view'])
  }),
  auditor: Object.freeze({
    label: '审计员',
    description: '只读监督：查看经营数据、操作日志，导出对账文件；不能修改任何余额、订单或账号',
    permissions: Object.freeze(['orders.view', 'reconciliation.export', 'audit.view'])
  })
});

export function roleLabel(role) {
  return ROLES[role] ? ROLES[role].label : role;
}

export function permissionsForRole(role) {
  return ROLES[role] ? [...ROLES[role].permissions] : [];
}

export function roleCan(role, permission) {
  return permissionsForRole(role).includes(permission);
}

export function roleCatalog() {
  return Object.entries(ROLES).map(([id, role]) => ({
    id, label: role.label, description: role.description, permissions: [...role.permissions]
  }));
}
