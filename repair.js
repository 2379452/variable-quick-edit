/**
 * 变量速改 · 变量体检
 *
 * 只做“高置信度”的可疑项提示：键名里带点、空白/不可见字符、重复层级、
 * 常见错误前缀、数字被写成字符串、JSON 被写成字符串、容器被写成标量等。
 * 命定之诗相关的路径规则只在数据形状明显匹配时启用，且默认只给高置信建议。
 */

import {
  entriesOf,
  getAtPath,
  isContainer,
  pathKey,
  safeNumberFromString,
  safeStringify,
  typeOf,
  typeLabel,
} from './core.js';

const SKIP_TOP = new Set([
  'schema',
  'initialized_lorebooks',
  'post_process_tags',
  '_post_process_worldbook_write_snapshots',
  'addon_archive',
  'addon_data',
  '_post_process_replica_state',
  '_post_process_pre_process_baseline',
  '_post_process_pre_workflow_baseline',
  'date',
]);

const MAX_ISSUES = 120;

const INVISIBLE_RE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
const CONTROL_RE = /[\u0000-\u001F\u007F]/g;
const VERSION_LIKE_RE = /^(?:v?\d+(?:[.．]\d+){1,}(?:[-+].*)?|\d+(?:[.．]\d+){2,}.*)$/i;

const ORPHAN_PROTAGONIST_FIELDS = new Set([
  '背包',
  '装备',
  '技能',
  '登神长阶',
  '资产',
  '状态效果',
]);

function readablePath(path) {
  return (path || []).map(String).join(' › ');
}

function issueId(scope, messageId, swipeIndex, path, kind) {
  return `${scope}|${messageId ?? ''}|${swipeIndex ?? ''}|${pathKey(path)}|${kind}`;
}

function cleanKeyText(key) {
  return String(key).replace(INVISIBLE_RE, '').replace(CONTROL_RE, '').trim();
}

function splitDottedKey(keyText) {
  if (!/[.．]/.test(keyText)) return null;
  if (VERSION_LIKE_RE.test(keyText)) return null;
  const parts = keyText
    .split(/[.．]/)
    .map(part => part.trim())
    .filter(Boolean);
  return parts.length > 1 ? parts : null;
}

function splitDataRoot(path) {
  if (path[0] === 'stat_data') {
    return { prefix: ['stat_data'], rel: path.slice(1) };
  }
  return { prefix: [], rel: path };
}

function looksLikeDestined(data) {
  const root = data && isContainer(data.stat_data) ? data.stat_data : data;
  if (!isContainer(root)) return false;
  const hits = ['主角', '关系列表', '世界', '事件', '命运点数'].filter(key =>
    Object.prototype.hasOwnProperty.call(root, key),
  );
  return hits.length >= 4;
}

function makeIssue(issue, meta) {
  const type = issue.type ?? typeOf(issue.value);
  return {
    severity: 'warning',
    confidence: 'high',
    repairKind: 'none',
    ...issue,
    type,
    autoFixable: (issue.repairKind || 'none') !== 'none',
    scope: meta.scope,
    messageId: meta.messageId,
    swipeIndex: meta.swipeIndex,
    chatId: meta.chatId,
    characterKey: meta.characterKey,
    label: meta.label,
  };
}

/**
 * 命定之诗的高置信路径别名。只在数据形状匹配时启用，
 * 不碰“命定系统”“根级背包”这类归属不确定的字段。
 */
function domainIssues(path, keyText, data, destined) {
  if (!destined) return [];
  const { prefix, rel } = splitDataRoot(path);
  const issues = [];
  const withPrefix = target => [...prefix, ...target];
  const add = (kind, targetRel, title, suggestion, options = {}) => {
    const targetPath = targetRel ? withPrefix(targetRel) : null;
    const conflict = targetPath ? getAtPath(data, targetPath) !== undefined : false;
    issues.push({
      kind,
      path,
      value: undefined,
      targetPath: conflict ? null : targetPath,
      repairKind: targetPath && !conflict ? 'move' : 'none',
      title,
      suggestion: conflict
        ? `${suggestion} 但目标路径已经存在，需要手动合并。`
        : suggestion,
      severity: options.severity || 'warning',
      confidence: conflict ? 'medium' : options.confidence || 'high',
    });
  };

  if (rel.length === 1 && rel[0] === '角色') {
    add(
      'domain_role_alias',
      ['主角'],
      '旧变量名「角色」',
      '「角色」应改为「主角」，可以把这一支整体移过去。',
    );
  }
  if (rel.length === 1 && (rel[0] === '时间' || rel[0] === '地点')) {
    add(
      'domain_world_field',
      ['世界', rel[0]],
      `「${rel[0]}」应在「世界」下`,
      `建议移到「世界.${rel[0]}」，和世界时间/地点保持一致。`,
    );
  }
  if (rel.length === 1 && rel[0] === '日历') {
    add(
      'domain_calendar_root',
      ['事件', '日历'],
      '「日历」应在「事件」下',
      '建议把整个日历移到「事件.日历」。',
    );
  }
  if (rel.length === 1 && (rel[0] === '临时' || rel[0] === '重复')) {
    add(
      'domain_calendar_type_root',
      ['事件', '日历', rel[0]],
      `「${rel[0]}」应在「事件.日历」下`,
      `建议移到「事件.日历.${rel[0]}」。`,
    );
  }
  if (rel.length === 2 && rel[0] === '事件' && rel[1] === '日程') {
    add(
      'domain_calendar_typo',
      ['事件', '日历'],
      '「事件.日程」是旧写法',
      '建议把「事件.日程」纠正为「事件.日历」。',
    );
  }
  if (keyText === '技能列表') {
    const parentRel = rel.slice(0, -1);
    add(
      'domain_skill_list',
      [...parentRel, '技能'],
      '「技能列表」应改为「技能」',
      '字段名应为「技能」，不是「技能列表」。',
    );
  }
  if (rel.length === 1 && rel[0] === '命定系统') {
    issues.push({
      kind: 'domain_deprecated_root',
      path,
      value: undefined,
      targetPath: null,
      repairKind: 'none',
      title: '「命定系统」已废弃',
      suggestion: '新版把角色放在「关系列表」，命运点数是根级「命运点数」；归属不确定，建议手动拆分。',
      severity: 'info',
      confidence: 'medium',
    });
  }
  if (rel.length === 1 && ORPHAN_PROTAGONIST_FIELDS.has(rel[0])) {
    issues.push({
      kind: 'domain_orphan_field',
      path,
      value: undefined,
      targetPath: null,
      repairKind: 'none',
      title: `根级「${rel[0]}」缺少归属`,
      suggestion: '该字段通常位于「主角」或「关系列表.{角色名}」下；脚本不猜角色，请手动移动。',
      severity: 'info',
      confidence: 'medium',
    });
  }
  if (rel[0] === '事件' && rel[1] === '日历' && rel.length >= 4) {
    const type = String(rel[2]);
    const id = String(rel[3]);
    if (type !== '临时' && type !== '重复') {
      issues.push({
        kind: 'domain_calendar_type',
        path,
        value: undefined,
        targetPath: null,
        repairKind: 'none',
        title: '日历事件类型不合法',
        suggestion: '「事件.日历」下只能是「临时」或「重复」。',
        severity: 'error',
        confidence: 'high',
      });
    } else if (!/^[A-Za-z0-9_]+$/.test(id)) {
      issues.push({
        kind: 'domain_calendar_id',
        path,
        value: undefined,
        targetPath: null,
        repairKind: 'none',
        title: '日历事件 ID 格式不合法',
        suggestion: '日历事件 ID 只允许字母、数字和下划线；脚本不自动改名，请手动处理。',
        severity: 'error',
        confidence: 'high',
      });
    }
  }

  return issues;
}

// MVU's native SchemaNode format. Its schema may be rebuilt from stat_data
// after a write, so the event caller supplies the pre-update schema.
function checkSchema(value, schema, report, path = ['stat_data']) {
  if (!schema || path.length > 96) return;
  const expected = schema.type;
  if (!['object', 'array', 'string', 'number', 'boolean'].includes(expected)) return;
  if (typeOf(value) !== expected) {
    report(path, value, 'schema_type', '变量类型与 Schema 不符',
      `Schema 要求${typeLabel(expected)}，当前为${typeLabel(typeOf(value))}。`);
    return;
  }
  if (expected === 'object' && typeOf(schema.properties) === 'object') {
    for (const [key, child] of Object.entries(schema.properties)) {
      const next = [...path, key];
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        checkSchema(value[key], child, report, next);
      } else if (child?.required === true) {
        report(next, undefined, 'schema_required', '缺少必填变量', 'Schema 将此字段标记为必填，但当前对象中没有这个字段。');
      }
    }
  } else if (expected === 'array' && schema.elementType) {
    // MVU infers elementType from item 0. The description in [value, description]
    // is not another instance of the value.
    const pair = value.length === 2 && typeof value[1] === 'string';
    value.forEach((item, i) => {
      if (!pair || i === 0) checkSchema(item, schema.elementType, report, [...path, i]);
    });
  }
}

export function detectVariableIssues(
  data,
  {
    scope,
    messageId = null,
    swipeIndex = null,
    label = '',
    entries = [],
    skipStatData = false,
    schema = data?.schema,
    chatId = '',
    characterKey = '',
  } = {},
) {
  const issues = [];
  const seen = new Set();
  let truncated = false;
  const destined = (scope === 'message' || scope === 'chat') && looksLikeDestined(data);
  const meta = { scope, messageId, swipeIndex, label, chatId, characterKey };

  const push = issue => {
    if (issues.length >= MAX_ISSUES) {
      truncated = true;
      return;
    }
    const id = JSON.stringify([chatId, issueId(scope, messageId, swipeIndex, issue.path, issue.kind)]);
    if (seen.has(id)) return;
    seen.add(id);
    issues.push({ ...makeIssue(issue, meta), id });
  };

  const walk = (node, path) => {
    if (issues.length >= MAX_ISSUES) return;

    const normalizedCollisions = new Set();
    if (isContainer(node) && !Array.isArray(node)) {
      const groups = new Map();
      for (const key of Object.keys(node)) {
        const cleaned = cleanKeyText(key);
        if (!cleaned) continue;
        if (!groups.has(cleaned)) groups.set(cleaned, []);
        groups.get(cleaned).push(key);
      }
      for (const [cleaned, keys] of groups) {
        if (keys.length < 2) continue;
        const dirtyKeys = keys.filter(key => key !== cleaned);
        if (dirtyKeys.length === 0) continue;
        for (const key of dirtyKeys) normalizedCollisions.add(key);
        for (const key of dirtyKeys) {
          const currentPath = [...path, key];
          const targetPath = [...path, cleaned];
          const conflict = getAtPath(data, targetPath) !== undefined;
          push({
            kind: 'duplicate_normalized_key',
            path: currentPath,
            value: node[key],
            targetPath,
            repairKind: conflict ? 'none' : 'move',
            title: '归一化后有重名变量',
            suggestion: conflict
              ? `「${JSON.stringify(key)}」和「${cleaned}」只差空白/不可见字符，但目标已经存在，需要手动合并。`
              : `「${JSON.stringify(key)}」和「${cleaned}」只差空白/不可见字符，建议合并成「${cleaned}」。`,
            severity: 'warning',
            confidence: conflict ? 'medium' : 'high',
          });
        }
      }
    }

    for (const [key, value] of entriesOf(node)) {
      if (issues.length >= MAX_ISSUES) {
        truncated = true;
        return;
      }
      const currentPath = [...path, key];
      const top = String(currentPath[0] ?? '');
      if (skipStatData && top === 'stat_data') continue;
      if (top.startsWith('_') || SKIP_TOP.has(top)) continue;

      const keyText = String(key);
      const valueType = typeOf(value);
      const cleanedKey = cleanKeyText(keyText);
      const dottedParts = splitDottedKey(keyText);

      if (dottedParts) {
        const targetPath = [...path, ...dottedParts];
        const conflict = getAtPath(data, targetPath) !== undefined;
        push({
          kind: 'key_with_dot',
          path: currentPath,
          value,
          type: valueType,
          targetPath,
          repairKind: conflict ? 'none' : 'move',
          title: '变量名里带了点',
          suggestion: conflict
            ? `「${keyText}」看起来是一条完整路径，但拆成「${readablePath(dottedParts)}」后会撞上已有变量，需要手动合并。`
            : `「${keyText}」看起来是一条完整路径，建议拆成「${readablePath(dottedParts)}」。`,
          severity: 'warning',
          confidence: conflict ? 'medium' : 'high',
        });
      } else if (keyText !== cleanedKey && !normalizedCollisions.has(keyText)) {
        const targetPath = [...path, cleanedKey];
        const conflict = cleanedKey === '' || getAtPath(data, targetPath) !== undefined;
        const reason = cleanedKey === ''
          ? '变量名只有空白或不可见字符'
          : '变量名里有空白/不可见字符';
        push({
          kind: 'key_whitespace',
          path: currentPath,
          value,
          type: valueType,
          targetPath: cleanedKey === '' ? null : targetPath,
          repairKind: conflict || cleanedKey === '' ? 'none' : 'move',
          title: reason,
          suggestion: cleanedKey === ''
            ? `键名是 ${JSON.stringify(keyText)}，脚本无法自动生成新名字，请手动改名。`
            : conflict
              ? `「${JSON.stringify(keyText)}」清理后是「${cleanedKey}」，但目标已经存在，需要手动合并。`
              : `「${JSON.stringify(keyText)}」清理后是「${cleanedKey}」，建议改名，避免脚本按名字取不到。`,
          severity: 'warning',
          confidence: conflict ? 'medium' : 'high',
        });
      }

      if (keyText.startsWith('/')) {
        const parts = keyText.split('/').filter(Boolean);
        if (parts.length > 1) {
          push({
            kind: 'pointer_as_key',
            path: currentPath,
            value,
            type: valueType,
            targetPath: [...path, ...parts],
            repairKind: getAtPath(data, [...path, ...parts]) === undefined ? 'move' : 'none',
            title: 'JSON Pointer 被当成了键名',
            suggestion: `键名「${keyText}」像一条 / 分隔的路径，建议拆成「${readablePath(parts)}」。`,
            severity: 'warning',
            confidence: 'high',
          });
        }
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
          severity: 'warning',
          confidence: 'high',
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
          repairKind: conflict ? 'none' : 'move',
          title: '路径里有重复层级',
          suggestion: conflict
            ? `路径里「${currentPath[duplicateIndex]}」重复了一次，但目标路径「${readablePath(targetPath)}」已经存在，需要手动合并。`
            : `路径里「${currentPath[duplicateIndex]}」重复了一次，建议合并到「${readablePath(targetPath)}」。`,
          severity: 'warning',
          confidence: conflict ? 'medium' : 'high',
        });
      }

      if (valueType === 'string') {
        const text = String(value).trim();
        if (
          (text.startsWith('{') || text.startsWith('[')) &&
          text.length > 1 &&
          text.length <= 200000
        ) {
          try {
            const parsed = JSON.parse(text);
            if (isContainer(parsed)) {
              push({
                kind: 'json_in_string',
                path: currentPath,
                value,
                type: valueType,
                targetPath: currentPath,
                targetValue: parsed,
                targetValueText: JSON.stringify(parsed),
                repairKind: 'set',
                title: 'JSON 被写成了字符串',
                suggestion: '这个值本身是一段 JSON 文本，建议还原成对象/数组，避免后续按字段读取时取不到。',
                severity: 'warning',
                confidence: 'high',
              });
            }
          } catch {
            /* 不是完整 JSON，继续当普通字符串 */
          }
        }
        if (/^(null|undefined|nan)$/i.test(text)) {
          push({
            kind: 'nullish_string',
            path: currentPath,
            value,
            type: valueType,
            targetPath: currentPath,
            targetValue: null,
            targetValueText: 'null',
            repairKind: 'set',
            title: '空值被写成了字符串',
            suggestion: `值是字符串「${text}」，如果本意是空值，建议改成 null；如果它是有意义的文本，请忽略。`,
            severity: 'info',
            confidence: 'medium',
          });
        }
      }

      for (const domainIssue of domainIssues(currentPath, keyText, data, destined)) {
        push(domainIssue);
      }

      if (isContainer(value)) walk(value, currentPath);
    }
  };

  walk(data, []);

  for (const entry of entries) {
    if (entry.scope !== scope) continue;
    if (scope === 'message') {
      if (entry.messageId !== messageId || entry.swipeIndex !== swipeIndex) continue;
    } else if (scope === 'character' && entry.characterKey && characterKey) {
      if (entry.characterKey !== characterKey) continue;
    }
    if (entry.kind !== 'changed') continue;

    if (
      typeof entry.oldValue === 'number' &&
      typeof entry.newValue === 'string'
    ) {
      const current = getAtPath(data, entry.path);
      if (typeof current !== 'string' || current.trim() !== entry.newValue.trim()) continue;
      const numeric = safeNumberFromString(entry.newValue);
      if (numeric.ok) {
        push({
          kind: 'number_as_string',
          path: entry.path,
          value: getAtPath(data, entry.path),
          type: typeOf(getAtPath(data, entry.path)),
          targetPath: entry.path,
          targetValue: numeric.value,
          targetValueText: String(numeric.value),
          repairKind: 'set',
          title: '数字被写成了字符串',
          suggestion: `这次更新把数字写成了字符串「${entry.newValue}」，建议转回数字 ${numeric.value}，避免后续计算异常。`,
          severity: 'warning',
          confidence: 'high',
        });
      } else if (/^-?\d+(\.\d+)?$/.test(String(entry.newValue).trim())) {
        push({
          kind: 'number_as_string_unsafe',
          path: entry.path,
          value: getAtPath(data, entry.path),
          type: typeOf(getAtPath(data, entry.path)),
          targetPath: entry.path,
          repairKind: 'none',
          title: '数字字符串需要人工确认',
          suggestion: `「${entry.newValue}」看起来是数字，但${numeric.reason}，脚本不自动转换。`,
          severity: 'info',
          confidence: 'medium',
        });
      }
    }

    if (
      isContainer(entry.oldValue) &&
      !isContainer(entry.newValue) &&
      entry.newValue !== undefined
    ) {
      const current = getAtPath(data, entry.path);
      if (safeStringify(current) === safeStringify(entry.newValue)) {
        push({
          kind: 'container_to_scalar',
          path: entry.path,
          value: current,
          type: typeOf(current),
          targetPath: entry.path,
          targetValue: entry.oldValue,
          targetValueText: JSON.stringify(entry.oldValue),
          repairKind: 'set',
          title: '对象/数组被覆盖成了单个值',
          suggestion: '这次更新把原来的对象/数组覆盖成了标量，建议恢复成更新前的结构。',
          severity: 'error',
          confidence: 'high',
        });
      }
    }

    if (
      typeof entry.oldValue === 'boolean' &&
      typeof entry.newValue === 'string' &&
      /^(true|false)$/i.test(entry.newValue.trim())
    ) {
      const current = getAtPath(data, entry.path);
      if (typeof current !== 'string' || current.trim().toLowerCase() !== entry.newValue.trim().toLowerCase()) {
        continue;
      }
      push({
        kind: 'boolean_as_string',
        path: entry.path,
        value: getAtPath(data, entry.path),
        type: typeOf(getAtPath(data, entry.path)),
        targetPath: entry.path,
        targetValue: entry.newValue.trim().toLowerCase() === 'true',
        targetValueText: entry.newValue.trim().toLowerCase(),
        repairKind: 'set',
        title: '布尔值被写成了字符串',
        suggestion: `这次更新把布尔值写成了字符串「${entry.newValue}」，建议转回 true/false。`,
        severity: 'warning',
        confidence: 'high',
      });
    }
  }

  if (!skipStatData && scope === 'message' && schema?.type === 'object' && isContainer(data?.stat_data)) {
    const typeIssues = new Map(issues.filter(issue =>
      ['number_as_string', 'boolean_as_string', 'container_to_scalar'].includes(issue.kind),
    ).map(issue => [pathKey(issue.path), issue]));
    checkSchema(data.stat_data, schema, (path, value, kind, title, suggestion) => {
      const existing = typeIssues.get(pathKey(path));
      if (existing) {
        existing.suggestion = suggestion + existing.suggestion;
        existing.severity = 'error';
        return;
      }
      push({ path, value, kind, title, suggestion, severity: 'error' });
    });
  }

  issues.truncated = truncated;
  return issues;
}
