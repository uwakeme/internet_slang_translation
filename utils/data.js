// 引入数据文件
const categories = require('../data/categories.js')
const allWords = require('../data/words.js')

// ---- 派生数据缓存（避免每次调用都 filter 全部词） ----
let _categoriesCache = null
let _wordsByCategoryCache = null
let _wordIndex = null
let _popularTagsCache = null

function firstSense(text) {
  var head = String(text).split(/[、，,；;]/)[0].trim()
  return head || String(text)
}

// 预建 id → 词条映射与小写检索索引，避免每次查询都全表扫描
function buildWordIndex() {
  var byId = new Map()
  var search = []
  for (var i = 0; i < allWords.length; i++) {
    var word = allWords[i]
    byId.set(word.id, word)
    search.push({
      word: word,
      wordLower: word.word.toLowerCase(),
      meaningLower: String(word.meaning || '').toLowerCase(),
      senseLower: firstSense(word.meaning).toLowerCase(),
      briefLower: String(word.brief || '').toLowerCase(),
      exampleLower: String(word.example || '').toLowerCase(),
      tagsLower: (word.tags || []).map(function (tag) { return tag.toLowerCase() })
    })
  }
  return { byId: byId, search: search }
}

function getWordIndex() {
  if (!_wordIndex) _wordIndex = buildWordIndex()
  return _wordIndex
}

function buildCategories() {
  const countMap = {}
  for (let i = 0; i < allWords.length; i++) {
    const cid = allWords[i].categoryId
    countMap[cid] = (countMap[cid] || 0) + 1
  }
  return categories.map(cat => ({
    ...cat,
    count: countMap[cat.id] || 0
  }))
}

function buildWordsByCategory() {
  const map = {}
  for (let i = 0; i < allWords.length; i++) {
    const w = allWords[i]
    if (!map[w.categoryId]) map[w.categoryId] = []
    map[w.categoryId].push(w)
  }
  return map
}

// 工具函数
function getCategories() {
  if (!_categoriesCache) _categoriesCache = buildCategories()
  return _categoriesCache
}

function getCategoriesByType(type) {
  return getCategories().filter(cat => cat.type === type)
}

function getWordsByCategory(categoryId) {
  if (!_wordsByCategoryCache) _wordsByCategoryCache = buildWordsByCategory()
  return _wordsByCategoryCache[categoryId] || []
}

function getAllWords() {
  return allWords
}

function getWordById(id) {
  const target = Number(id)
  if (!target || isNaN(target)) return null
  return getWordIndex().byId.get(target) || null
}

// 搜索功能：命中后按相关性排序（词条精确 > 词条前缀 > brief > 首义 > 释义 > 标签 > 示例）
function searchWords(keyword) {
  if (!keyword || keyword.trim() === '') return []

  const searchTerm = keyword.trim().toLowerCase()
  const search = getWordIndex().search
  const matched = []

  for (let i = 0; i < search.length; i++) {
    const item = search[i]
    let rank = -1
    if (item.wordLower === searchTerm) rank = 0
    else if (item.wordLower.indexOf(searchTerm) === 0) rank = 1
    else if (item.briefLower === searchTerm) rank = 2
    else if (item.senseLower === searchTerm) rank = 3
    else if (item.meaningLower.indexOf(searchTerm) !== -1) rank = 4
    else if (item.tagsLower.indexOf(searchTerm) !== -1) rank = 5
    else if (item.exampleLower.indexOf(searchTerm) !== -1) rank = 6
    else {
      for (let t = 0; t < item.tagsLower.length; t++) {
        if (item.tagsLower[t].indexOf(searchTerm) !== -1) { rank = 7; break }
      }
    }
    if (rank >= 0) matched.push({ rank: rank, word: item.word })
  }

  matched.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank
    return a.word.id - b.word.id
  })
  return matched.map(entry => entry.word)
}

function searchByTag(tag) {
  const normalized = String(tag).trim().toLowerCase()
  return allWords.filter(word =>
    word.tags.some(t => t.toLowerCase() === normalized)
  )
}

function getPopularTags() {
  if (_popularTagsCache) return _popularTagsCache
  const tagCount = {}
  allWords.forEach(word => {
    word.tags.forEach(tag => {
      tagCount[tag] = (tagCount[tag] || 0) + 1
    })
  })

  _popularTagsCache = Object.entries(tagCount)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 20)
    .map(([tag]) => tag)
  return _popularTagsCache
}

// 相关词条：按「共享标签数 + 同分类」打分，再在同分组内按 id 做稳定轮换，
// 避免同一分类的每个词都拿到完全相同的前 5 个词
function getRelatedWords(wordId, limit = 5) {
  const currentWord = getWordById(wordId)
  if (!currentWord) return []

  const currentTags = {}
  ;(currentWord.tags || []).forEach(tag => { currentTags[tag.toLowerCase()] = true })

  const pool = []
  for (let i = 0; i < allWords.length; i++) {
    const candidate = allWords[i]
    if (candidate.id === currentWord.id) continue
    let shared = 0
    const tags = candidate.tags || []
    for (let j = 0; j < tags.length; j++) {
      if (currentTags[tags[j].toLowerCase()]) shared++
    }
    const score = shared * 10 + (candidate.categoryId === currentWord.categoryId ? 1 : 0)
    if (score <= 0) continue
    pool.push({ word: candidate, score: score })
  }
  if (!pool.length) return []

  pool.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score
    return a.word.id - b.word.id
  })

  const picked = []
  let cursor = 0
  while (picked.length < limit && cursor < pool.length) {
    const score = pool[cursor].score
    const group = []
    while (cursor < pool.length && pool[cursor].score === score) {
      group.push(pool[cursor].word)
      cursor++
    }
    const offset = (currentWord.id * 13) % group.length
    for (let i = 0; i < group.length && picked.length < limit; i++) {
      picked.push(group[(offset + i) % group.length])
    }
  }
  return picked
}

// 今日热词：从网络热词分类中按日期轮换，同一天结果稳定
const HOT_WORDS_COUNT = 8

function getTodayHotWords(date) {
  const pool = getWordsByCategory(15)
  if (!pool.length) return []

  const d = date || new Date()
  const yearStart = new Date(d.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((d - yearStart) / 86400000)
  const offset = (dayOfYear * HOT_WORDS_COUNT) % pool.length

  const list = []
  const count = Math.min(HOT_WORDS_COUNT, pool.length)
  for (let i = 0; i < count; i++) {
    list.push(pool[(offset + i) % pool.length])
  }
  return list
}

module.exports = {
  getCategories,
  getCategoriesByType,
  getJargonCategories: () => getCategoriesByType('jargon'),
  getProfessionalCategories: () => getCategoriesByType('professional'),
  getWordsByCategory,
  getAllWords,
  getWordById,
  searchWords,
  searchByTag,
  getPopularTags,
  getRelatedWords,
  getTodayHotWords
}
