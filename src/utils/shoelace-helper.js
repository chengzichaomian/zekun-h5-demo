/**
 * Shoelace 表单辅助工具。
 *
 * 说明：本文件中的函数通过全局作用域被各 API 模块的 <script> 直接调用，
 * 因此不做模块导出。
 */

/**
 * 遍历表单元素，把 FormData 序列化为普通对象。
 * 同名多值（如多选 checkbox）会聚合为数组。
 * @param {HTMLFormElement} form
 * @returns {Object}
 */
function serializeFormElement(form) {
  const formData = new FormData(form);
  const object = {};
  formData.forEach((value, key) => {
    if (Reflect.has(object, key)) {
      const entry = object[key];
      if (Array.isArray(entry)) {
        entry.push(value);
      } else {
        object[key] = [object[key], value];
      }
    } else {
      object[key] = value;
    }
  });
  return object;
}

/**
 * 按选择器取表单并序列化为对象；选择器无匹配时返回空对象。
 * @param {string} formSelector
 * @returns {Object}
 */
function serializeFormBySelector(formSelector) {
  const form = document.querySelector(formSelector);
  if (!form) {
    return {};
  }
  return serializeFormElement(form);
}

/**
 * 向一个或多个 sl-select 追加 sl-option。
 * @param {string|string[]} eleSelector
 * @param {{value: string, label?: string, selected?: boolean, disabled?: boolean}} params
 */
function appendNewOption(eleSelector, params) {
  const eleSelectors = Array.isArray(eleSelector) ? eleSelector : [eleSelector];
  for (const selector of eleSelectors) {
    appendNewOptionToSelect(selector, params);
  }
}

/**
 * 向单个 sl-select 追加 sl-option；元素不存在时静默跳过。
 * @param {string} eleSelector
 * @param {{value: string, label?: string, selected?: boolean, disabled?: boolean}} params
 */
function appendNewOptionToSelect(eleSelector, params) {
  const selectEle = document.querySelector(eleSelector);
  if (!selectEle) {
    return;
  }
  const { value, label, selected = false, disabled = false } = params;

  const newOptionEle = document.createElement('sl-option');
  newOptionEle.value = value;
  newOptionEle.textContent = label || value;
  newOptionEle.selected = selected;
  newOptionEle.disabled = disabled;

  selectEle.appendChild(newOptionEle);
}
