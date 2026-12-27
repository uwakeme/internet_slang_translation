var dataModule = require('../../utils/data.js')

var SECTION_COLORS = ['#ff7a59', '#7db7ff', '#8ee0b0', '#ffd166']
var SELECTED_CATEGORY_IDS = [1, 2, 8, 6]
var HOT_WORDS_LIMIT = 8
var WORDS_PER_CATEGORY = 3
var MEANING_MAX_LEN = 20

function shortenMeaning(meaning) {
  return meaning.length > MEANING_MAX_LEN
    ? meaning.substring(0, MEANING_MAX_LEN) + '...'
    : meaning
}

function currentEditionTime() {
  var now = new Date()
  return ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2)
}

function buildHotWords() {
  // 今日热词从「网络热词」分类按日期轮换（见 utils/data.js getTodayHotWords）
  return dataModule.getTodayHotWords().slice(0, HOT_WORDS_LIMIT)
}

function buildCategorySections(categories) {
  var sections = []
  for (var i = 0; i < SELECTED_CATEGORY_IDS.length; i++) {
    var catId = SELECTED_CATEGORY_IDS[i]
    var cat = null
    for (var j = 0; j < categories.length; j++) {
      if (categories[j].id === catId) { cat = categories[j]; break }
    }
    if (!cat) continue

    var words = dataModule.getWordsByCategory(catId)
      .slice(0, WORDS_PER_CATEGORY)
      .map(function (w) {
        return { id: w.id, word: w.word, meaning: shortenMeaning(w.meaning) }
      })

    sections.push({
      id: cat.id,
      name: cat.name,
      iconType: cat.iconType,
      icon: cat.icon,
      color: SECTION_COLORS[i],
      words: words
    })
  }
  return sections
}

Page({
  data: {
    hotWords: [],
    categorySections: [],
    categoryTotal: 0,
    editionTime: '',
    loading: true,
    error: '',
    previewWord: null
  },

  onLoad: function () {
    this.loadData()
  },

  onShow: function () {
    this.setData({ editionTime: currentEditionTime() })
  },

  loadData: function () {
    this.setData({ loading: true, error: '' })
    try {
      var hotRaw = buildHotWords()
      var hotWords = hotRaw.map(function (w) {
        return { id: w.id, word: w.word, meaning: shortenMeaning(w.meaning) }
      })
      var preview = hotRaw[0]
      var previewWord = preview
        ? { id: preview.id, word: preview.word, meaning: preview.meaning }
        : null
      this.setData({
        hotWords: hotWords,
        categorySections: buildCategorySections(dataModule.getCategories()),
        categoryTotal: dataModule.getCategories().length,
        editionTime: currentEditionTime(),
        previewWord: previewWord,
        loading: false
      })
    } catch (err) {
      console.error('[index onLoad] failed:', err)
      this.setData({ loading: false, error: '首页加载失败，请重试' })
    }
  },

  onShareAppMessage: function () {
    return {
      title: '互联网黑话翻译器｜黑话人话一键互译',
      path: '/pages/index/index'
    }
  },

  onShareTimeline: function () {
    return { title: '互联网黑话翻译器｜黑话人话一键互译' }
  },

  goToSearch: function () {
    wx.navigateTo({
      url: '/pages/search/search'
    })
  },

  goToWordDetail: function (e) {
    var wordId = e.currentTarget.dataset.id
    if (!wordId) return
    wx.navigateTo({
      url: '/pages/wordDetail/wordDetail?id=' + wordId
    })
  },

  goToCategory: function (e) {
    var categoryId = e.currentTarget.dataset.id
    wx.navigateTo({
      url: '/pages/wordList/wordList?categoryId=' + categoryId
    })
  }
})
