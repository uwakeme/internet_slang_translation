var translator = require('../../utils/translator.js')
var dataModule = require('../../utils/data.js')
var storage = require('../../utils/storage.js')

var HISTORY_KEY = 'translate_history'
var HISTORY_LIMIT = 20

function decodeParam(value) {
  if (!value) return ''
  try {
    return decodeURIComponent(value)
  } catch (error) {
    console.error('翻译参数编码无效', error)
    return ''
  }
}

// 按码点切分截断，避免切断 emoji 代理对
function truncate(text, limit) {
  var value = String(text || '')
  var chars = value.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]/g) || []
  return chars.length > limit ? chars.slice(0, limit).join('') : value
}

function stripHistory(item) {
  return {
    original: item.original,
    translated: item.translated,
    time: item.time,
    mode: item.mode
  }
}

function withHistoryKey(list) {
  return list.map(function (item) {
    return {
      key: item.mode + ':' + item.original,
      original: item.original,
      translated: item.translated,
      time: item.time,
      mode: item.mode
    }
  })
}

Page({
  data: {
    mode: 'toHuman',
    inputText: '',
    result: '',
    resultSegments: [],
    alternatives: [],
    noMatch: false,
    history: [],
    inputFocus: false,
    animName: 'cityIn'
  },

  onLoad: function (options) {
    options = options || {}
    this.loadHistory()
    var word = decodeParam(options.word)
    if (word) {
      this.setData({ inputText: word, mode: 'toHuman' })
      this.translate()
    }
  },

  onShow: function () {
    var app = getApp()
    var pending = app && app.globalData && app.globalData.pendingTranslate
    if (!pending) return
    app.globalData.pendingTranslate = null
    var mode = pending.mode === 'toJargon' ? 'toJargon' : 'toHuman'
    this.setData({
      inputText: String(pending.text || ''),
      mode: mode,
      result: '',
      resultSegments: [],
      alternatives: [],
      noMatch: false
    })
    if (this.data.inputText.trim()) this.translate()
  },

  switchMode: function (e) {
    var mode = e.currentTarget.dataset.mode === 'toJargon' ? 'toJargon' : 'toHuman'
    this.setData({
      mode: mode,
      result: '',
      resultSegments: [],
      alternatives: [],
      noMatch: false
    })
    // 切换方向保留已输入内容，并立即按新方向翻译
    if (this.data.inputText.trim()) this.translate()
  },

  onInput: function (e) {
    this.setData({ inputText: e.detail.value })
  },

  onInputFocus: function () {
    this.setData({ inputFocus: true })
  },

  onInputBlur: function () {
    this.setData({ inputFocus: false })
  },

  translate: function () {
    var mode = this.data.mode
    var trimmed = this.data.inputText.trim()
    if (!trimmed) {
      wx.showToast({ title: '请输入内容', icon: 'none' })
      return
    }

    var res = mode === 'toHuman'
      ? translator.translateToHuman(trimmed)
      : translator.translateToJargon(trimmed)

    var segments = res.segments.map(function (segment, index) {
      return Object.assign({}, segment, { uid: index })
    })

    this.setData({
      result: res.text,
      resultSegments: segments,
      alternatives: this.buildAlternatives(segments),
      noMatch: res.matched === 0,
      animName: this.data.animName === 'cityIn' ? 'cityInB' : 'cityIn'
    })

    // 没有命中任何词条时不写历史，避免历史被无意义的原文刷满
    if (res.matched > 0) this.saveHistory(trimmed, res.text, mode)
    wx.vibrateShort({ type: 'light' })
  },

  // 每个命中位置列出全部候选（含当前用词），方便随时切回
  buildAlternatives: function (segments) {
    var list = []
    segments.forEach(function (segment) {
      if (!segment.matched || !segment.candidates) return
      segment.candidates.forEach(function (candidate) {
        list.push({
          key: segment.matchIndex + ':' + candidate.word,
          matchIndex: segment.matchIndex,
          word: candidate.word,
          current: candidate.word === segment.text
        })
      })
    })
    return list
  },

  selectAlternative: function (e) {
    var matchIndex = Number(e.currentTarget.dataset.matchIndex)
    var word = e.currentTarget.dataset.word
    var segments = this.data.resultSegments.map(function (segment) {
      return segment.matched && segment.matchIndex === matchIndex
        ? Object.assign({}, segment, { text: word })
        : segment
    })
    var result = segments.map(function (segment) { return segment.text }).join('')
    this.setData({
      result: result,
      resultSegments: segments,
      alternatives: this.buildAlternatives(segments)
    })
    this.updateHistory(result)
  },

  saveHistory: function (original, translated, mode) {
    var history = this.data.history.filter(function (item) {
      return item.original !== original || item.mode !== mode
    })
    var now = new Date()
    var time = ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2)
    history.unshift({ original: original, translated: translated, time: time, mode: mode })
    history = history.slice(0, HISTORY_LIMIT)

    if (storage.writeArray(HISTORY_KEY, history.map(stripHistory))) {
      this.setData({ history: withHistoryKey(history) })
    } else {
      wx.showToast({ title: '翻译完成，历史保存失败', icon: 'none' })
    }
  },

  updateHistory: function (result) {
    var input = this.data.inputText.trim()
    var mode = this.data.mode
    var history = this.data.history.map(function (item) {
      return item.original === input && item.mode === mode
        ? Object.assign({}, item, { translated: result })
        : item
    })
    if (storage.writeArray(HISTORY_KEY, history.map(stripHistory))) {
      this.setData({ history: history })
    }
  },

  copyResult: function () {
    wx.setClipboardData({
      data: this.data.result,
      success: function () {
        wx.showToast({ title: '复制成功', icon: 'success' })
      },
      fail: function () {
        wx.showToast({ title: '复制失败', icon: 'none' })
      }
    })
  },

  clearHistory: function () {
    var self = this
    wx.showModal({
      title: '确认清空',
      content: '确定要清空所有翻译历史吗？',
      success: function (res) {
        if (!res.confirm) return
        if (!storage.removeKey(HISTORY_KEY)) {
          wx.showToast({ title: '清空失败，请重试', icon: 'none' })
          return
        }
        self.setData({ history: [] })
        wx.showToast({ title: '已清空', icon: 'success' })
      }
    })
  },

  loadHistory: function () {
    this.setData({ history: withHistoryKey(storage.readHistory(HISTORY_KEY)) })
  },

  onHistoryTap: function (e) {
    var original = e.currentTarget.dataset.original
    var mode = e.currentTarget.dataset.mode
    if (!original) return
    this.setData({
      inputText: original,
      mode: mode === 'toJargon' ? 'toJargon' : 'toHuman',
      result: '',
      resultSegments: [],
      alternatives: [],
      noMatch: false
    })
    this.translate()
  },

  onShareAppMessage: function () {
    var input = this.data.inputText.trim()
    var result = this.data.result
    var exact = dataModule.getAllWords().find(function (item) {
      return item.word === input
    })
    return {
      title: result
        ? truncate(input, 12) + ' → ' + truncate(result, 16)
        : '黑话人话一键互译｜互联网黑话翻译器',
      path: exact
        ? '/pages/wordDetail/wordDetail?id=' + exact.id
        : '/pages/index/index'
    }
  }
})
