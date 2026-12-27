var dataModule = require('../../utils/data.js')

var MAX_STAGGER = 5
var STAGGER_STEP = 0.05

function withStagger(list) {
  return list.map(function (item, index) {
    return Object.assign({}, item, {
      delay: Math.min(index, MAX_STAGGER) * STAGGER_STEP
    })
  })
}

Page({
  data: {
    jargonCategories: [],
    professionalCategories: []
  },

  onLoad: function() {
    this.loadCategories()
  },

  loadCategories: function() {
    this.setData({
      jargonCategories: withStagger(dataModule.getJargonCategories()),
      professionalCategories: withStagger(dataModule.getProfessionalCategories())
    })
  },

  goToFavorites: function() {
    wx.navigateTo({
      url: '/pages/wordList/wordList?favorites=1'
    })
  },

  goToWordList: function(e) {
    var categoryId = e.currentTarget.dataset.id
    wx.navigateTo({
      url: '/pages/wordList/wordList?categoryId=' + categoryId
    })
  },

  onShareAppMessage: function() {
    var total = dataModule.getCategories().length
    return {
      title: '互联网黑话词库｜' + total + '大分类一次看懂',
      path: '/pages/index/index'
    }
  }
})
