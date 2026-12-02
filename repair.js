/**
 * 变量速改 · 变量体检
 *
 * 只做“高置信度”的可疑项提示：键名里带点、空白键名、重复层级、
 * 常见错误前缀、数字被写成字符串。不会猜测业务字段应该放在哪个父级。
 */

import { entriesOf, getAtPath, isContainer, pathKey, typeOf } from './core.js';

const SKIP_TOP = new Set([
  'schema',
  'initialized_lorebooks',
  'post_process_tags',
  '_post_process_worldbook_write_snapshots',
  'addon_archive',
  '_post_process_replica_state',
  '_post_process_pre_workflow_baseline',
]);

const MAX_ISSUES = 80;

function readablePath(path) {
  return (path || []).map(String).join(' › ');
}

function issueId(scope, messageId, swipeIndex, path, kind) {
  return `${scope}|${messageId ?? ''}|${swipeIndex ?? ''}|${pathKey(path)}|${kind}`;
}

export function detectVariableIssues(
  data,
  { scope, messageId = null, swipeIndex = null, label = '', entries = [] } = {},
) {
  const issues = [];
  const seen = new Set();

  const push = issue => {
    if (issues.length >= MAX_ISSUES) return;
    const id = issueId(scope, messageId, swipeIndex, issue.path, issue.kind);
    if (seen.has(id)) return;
    seen.add(id);
    issues.push({
      ...issue,
      id,
      scope,
      messageId,
      swipeIndex,
      label,
    });
  };

  const walk = (node, path) => {
    if (issues.length >= MAX_ISSUES) return;
    for (const [key, value] of entriesOf(node)) {
      const currentPath = [...path, key];
      const top = String(currentPath[0] ?? '');
      if (top.startsWith('_') || SKIP_TOP.has(top)) continue;

      const keyText = String(key);
      const valueType = typeOf(value);

      if (keyText.includes('.')) {
        const parts = keyText
          .split('.')
          .map(part => part.trim())
          .filter(Boolean);
        if (parts.length > 1) {
          const targetPath = [...path, ...parts];
          const conflict = getAtPath(data, targetPath) !== undefined;
          push({
            kind: 'key_with_dot',
            path: currentPath,
            value,
            type: valueType,
            targetPath,
            repairKind: 'move',
            title: '变量名里带了点',
            suggestion: conflict
              ? `「${keyText}」看起来是一条完整路径，但拆成「${readablePath(parts)}」后会撞上已有变量，需要手动合并。`
              : `「${keyText}」看起来是一条完整路径，建议拆成「${readablePath(parts)}」两层。`,
          });
        }
      }

      if (keyText.trim() !== keyText) {
        const targetPath = [...path, keyText.trim()];
        push({
          kind: 'key_whitespace',
          path: currentPath,
          value,
          type: valueType,
          targetPath,
          repairKind: 'move',
          title: '变量名前后有空格',
          suggestion: `建议把变量名改成「${keyText.trim() || '(空)'}」，避免脚本按名字取不到。`,
        });
      }

      if (keyText === 'status_current_variables' && isContainer(value)) {
        push({
          kind: 'wrong_prefix',
          path: currentPath,
          value,
          type: valueType,
          targetPath: path,
          repairKind: 'unwrap',
          title: '多余的 status_current_variables 前缀',
          suggestion: '这层前缀通常是更新脚本写错造成的；建议把下面的子项提升到上一层，并删除这个包裹。',
        });
      }

      const duplicateIndex = currentPath.findIndex(
        (segment, index) => index > 0 && String(segment) === String(currentPath[index - 1]),
      );
      if (duplicateIndex > 0) {
        const targetPath = currentPath.filter((_, index) => index !== duplicateIndex);
        const conflict = getAtPath(data, targetPath) !== undefined;
        push({
          kind: 'duplicate_segment',
          path: currentPath,
          value,
          type: valueType,
          targetPath,
          repairKind: 'move',
          title: '路径里有重复层级',
          suggestion: conflict
            ? `路径里「${currentPath[duplicateIndex]}」重复了一次，但目标路径「${readablePath(targetPath)}」已经存在，需要手动合并。`
            : `路径里「${currentPath[duplicateIndex]}」重复了一次，建议合并到「${readablePath(targetPath)}」。`,
        });
      }

      if (isContainer(value)) walk(value, currentPath);
    }
  };

  walk(data, []);

  for (const entry of entries) {
    if (entry.scope !== scope) continue;
    if (scope === 'message') {
      if (entry.messageId !== messageId || entry.swipeIndex !== swipeIndex) continue;
    }
    if (entry.kind !== 'changed') continue;
    if (
      typeof entry.oldValue === 'number' &&
      typeof entry.newValue === 'string' &&
      /^-?\d+(\.\d+)?$/.test(entry.newValue.trim())
    ) {
      push({
        kind: 'number_as_string',
        path: entry.path,
        value: getAtPath(data, entry.path),
        type: typeOf(getAtPath(data, entry.path)),
        targetPath: entry.path,
        targetValue: Number(entry.newValue),
        repairKind: 'set',
        title: '数字被写成了字符串',
        suggestion: `这次更新把数字写成了字符串「${entry.newValue}」，建议转回数字 ${Number(entry.newValue)}，避免后续计算异常。`,
      });
    }
  }

  return issues;
}
