class EventBus {
  constructor() {
    this.eventMap = new Map();
    this.apiCallbackMap = new WeakMap();
  }

  /**
   * 根据事件名称添加回调
   * @param {String} eventName
   * @param {Function} handles
   */
  on(eventName, handles) {
    const callback = function (...args) {
      try {
        handles.apply(undefined, args);
      } catch (error) {
        console.error(error);
      }
    };
    this.apiCallbackMap.set(handles, callback);
    if (this.eventMap.has(eventName)) {
      this.eventMap.get(eventName).add(callback);
    } else {
      this.eventMap.set(eventName, new Set([callback]));
    }
  }

  /**
   * 根据事件名称和handles，删除对应的回调
   * @param {String} eventName
   * @param {Function} handles
   */
  off(eventName, handles) {
    const apiEvent = this.eventMap.get(eventName);
    if (apiEvent) {
      if (!handles) {
        apiEvent.clear();
      } else {
        const callback = this.apiCallbackMap.get(handles);
        apiEvent.delete(callback);
      }
    }
  }

  /**
   * 根据事件名称获取回调列表
   * @param {String} eventName
   * @returns
   */
  get(eventName) {
    return this.eventMap.get(eventName);
  }

  /**
   * 根据事件名称执行全部的相关回调
   * @param {String} eventName
   * @param {Object} params
   */
  emit(eventName, ...params) {
    const apiEvent = this.eventMap.get(eventName);
    if (apiEvent) {
      for (const callback of apiEvent) {
        callback.call(this, ...params);
      }
    }
  }
}

window.EventBus = EventBus;
window.globalApiSuccessHook = new EventBus(); // 全局的api成功回调
window.globalApiFailHook = new EventBus(); // 全局的api失败回调

window.apiSuccessHookMap = {};
window.apiFailHookMap = {};

window.initApiHookModule = (name) => {
  window.apiSuccessHookMap[name] = new EventBus();
  window.apiFailHookMap[name] = new EventBus();
};

const handler = {
  get(obj, prop) {
    if (!Object.prototype.hasOwnProperty.call(obj, prop)) {
      return undefined;
    }
    if (!(obj[prop] instanceof Function)) {
      return obj[prop];
    }
    // api的成功、失败的回调触发监听的Hook
    return function (...params) {
      !params.length && (params = [{}]); //兼容空参数
      const { success = () => {}, fail = () => {} } = params[0]; // 只处理第一个参数，即api参数对象
      params[0].success = (...results) => {
        for (const moduleName in window.apiSuccessHookMap) {
          window.apiSuccessHookMap[moduleName] && window.apiSuccessHookMap[moduleName].emit(prop, ...results);
        }
        success(...results);
      };
      params[0].fail = (...errs) => {
        for (const moduleName in window.apiFailHookMap) {
          window.apiFailHookMap[moduleName] && window.apiFailHookMap[moduleName].emit(prop, ...errs);
        }
        fail(...errs);
      };
      return obj[prop].apply(obj, params);
    };
  }
};

window.ma = new Proxy(window.ma, handler);