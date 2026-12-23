/**
 * @author fmz200
 * @function 小红书去广告、净化、解除下载限制、画质增强等
 * @date 2026-12-23
 */

const $ = new Env('小红书');

function safeParse(str, fallback = null) {
  if (typeof str !== 'string' || !str) return fallback;
  try {
    return JSON.parse(str);
  } catch (_) {
    return fallback;
  }
}

function buildCleanHeaders(srcHeaders) {
  if (!srcHeaders || typeof srcHeaders !== 'object') return undefined;
  const keys = Object.keys(srcHeaders);
  if (keys.length === 0) return undefined;
  const drop = new Set([
    'content-length',
    'content-encoding',
    'transfer-encoding',
    'connection',
    'keep-alive',
    'etag',
    'digest',
    'content-md5',
  ]);
  const out = {};
  for (const k of keys) {
    if (!drop.has(k.toLowerCase())) {
      out[k] = srcHeaders[k];
    }
  }
  return out;
}

function hasNonEmptyAdField(target, key) {
  if (!target || typeof target !== 'object') return false;
  if (!Object.prototype.hasOwnProperty.call(target, key)) return false;
  const val = target[key];
  return val !== null && val !== undefined && val !== false && val !== '';
}

function isFeedAd(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.is_ads === true || item.is_ad === true) return true;
  if (
    item.model_type === 'live_v2' ||
    item.model_type === 'ads' ||
    item.model_type === 'ad' ||
    item.model_type === 'advertisement' ||
    item.model_type === 'questionnaire_survey'
  ) {
    return true;
  }
  if (
    hasNonEmptyAdField(item, 'ads_info') ||
    hasNonEmptyAdField(item, 'ad_info') ||
    hasNonEmptyAdField(item, 'ad') ||
    hasNonEmptyAdField(item, 'order_cooperate')
  ) {
    return true;
  }
  if (Boolean(item.card_icon)) return true;
  const nested = item.note_card || item.note;
  if (
    nested &&
    typeof nested === 'object' &&
    (nested.is_ads === true ||
      nested.is_ad === true ||
      hasNonEmptyAdField(nested, 'ads_info') ||
      hasNonEmptyAdField(nested, 'ad_info'))
  ) {
    return true;
  }
  if (
    Array.isArray(item.note_attributes) &&
    item.note_attributes.some((a) => typeof a === 'string' && /^(?:goods|cooperate|pgy)$/i.test(a))
  ) {
    return true;
  }
  return false;
}

function cleanFeedItems(list) {
  if (!Array.isArray(list)) return list;
  const out = [];
  for (const item of list) {
    if (isFeedAd(item)) continue;
    if (item && typeof item === 'object' && item.related_ques) {
      delete item.related_ques;
    }
    out.push(item);
  }
  return out;
}

(() => {
  try {
    const url = typeof $request !== 'undefined' && $request && $request.url ? String($request.url) : '';
    const rsp_body = typeof $response !== 'undefined' && $response ? $response.body : '';
    if (typeof rsp_body !== 'string' || !rsp_body) {
      $done({});
      return;
    }

    let obj = safeParse(rsp_body);
    if (!obj || typeof obj !== 'object') {
      $done({});
      return;
    }

    const before = JSON.stringify(obj);
    let finished = false;
    function finish(nextObj) {
      if (finished) return;
      finished = true;
      const out = JSON.stringify(nextObj);
      if (!out || out === before) {
        $done({});
        return;
      }
      const headers = buildCleanHeaders($response && $response.headers);
      $done(headers ? { body: out, headers } : { body: out });
    }

    if (url.includes('/search/banner_list')) {
      if (obj.data && typeof obj.data === 'object') {
        obj.data = {};
      }
    }

    if (url.includes('/search/hot_list')) {
      // 热搜列表
      if (obj.data && typeof obj.data === 'object') {
        obj.data.items = [];
      }
    }

    if (url.includes('/search/hint')) {
      // 搜索栏填充词
      if (obj.data && typeof obj.data === 'object') {
        obj.data.hint_words = [];
      }
    }

    if (url.includes('/search/trending')) {
      // 搜索栏
      if (obj.data && typeof obj.data === 'object') {
        obj.data.queries = [];
        obj.data.hint_word = {};
      }
    }

    if (url.includes('/search/notes')) {
      // 搜索结果
      if (Array.isArray(obj.data?.items) && obj.data.items.length > 0) {
        obj.data.items = obj.data.items.filter((i) => i?.model_type === 'note' && !isFeedAd(i));
      }
    }

    if (url.includes('/system_service/config')) {
      // 整体配置（同步清理开屏、推广横幅、弹窗与水印图路径）
      const item = [
        'app_theme',
        'loading_img',
        'splash',
        'store',
        'watermark_pic_path',
        'home_banner',
        'home_top_banner',
        'my_banner',
        'setting_banner',
        'pop_event',
        'banner_event',
      ];
      if (obj.data && typeof obj.data === 'object') {
        for (const i of item) {
          delete obj.data[i];
        }
      }
    }

    if (url.includes('/system/service/ui/config')) {
      if (obj?.data?.sideConfigHomepage?.componentConfig?.sidebar_config_cny_2025) {
        obj.data.sideConfigHomepage.componentConfig.sidebar_config_cny_2025 = {};
      }
      if (obj?.data?.sideConfigPersonalPage?.componentConfig?.sidebar_config_cny_2025) {
        obj.data.sideConfigPersonalPage.componentConfig.sidebar_config_cny_2025 = {};
      }
    }

    if (url.includes('/system_service/splash_config')) {
      // 开屏广告：直接清空广告组/实时竞价组并将每日上限置 0（不依赖时间戳位数）
      if (obj?.data && typeof obj.data === 'object') {
        if (Array.isArray(obj.data.ads_groups)) obj.data.ads_groups = [];
        if (Array.isArray(obj.data.bidding_ads)) obj.data.bidding_ads = [];
        if (Array.isArray(obj.data.splash_groups)) obj.data.splash_groups = [];
        if ('per_day_max_show' in obj.data) obj.data.per_day_max_show = 0;
      }
    }

    if (url.includes('/note/imagefeed') || url.includes('/note/feed')) {
      // 信息流 / 笔记详情 图片
      const entries = Array.isArray(obj?.data) ? obj.data : [];
      const cachedImages = [];
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const notes = Array.isArray(entry.note_list)
          ? entry.note_list
          : (entry.images_list || entry.media_save_config ? [entry] : []);
        for (const item of notes) {
          if (!item || typeof item !== 'object') continue;
          // 强制开启保存并禁用图片水印
          item.media_save_config = Object.assign(
            {},
            item.media_save_config && typeof item.media_save_config === 'object' ? item.media_save_config : {},
            {
              disable_save: false,
              disable_watermark: true,
              disable_weibo_cover: true,
            }
          );

          if (Array.isArray(item.share_info?.function_entries) && item.share_info.function_entries.length > 0) {
            // 下载限制
            const hasDownload = item.share_info.function_entries.some((e) => e?.type === 'video_download');
            if (!hasDownload) {
              item.share_info.function_entries.unshift({ type: 'video_download' });
            }
          }

          // 新版下载限制（同时移除作者禁下载 reason）
          if (Array.isArray(item.function_switch)) {
            item.function_switch.forEach((sw) => {
              if (sw && (sw.type === 'image_download' || sw.type === 'video_download')) {
                sw.enable = true;
                if ('reason' in sw) delete sw.reason;
              }
            });
          }

          // 复制权限
          const options = item.note_text_press_options;
          if (Array.isArray(options)) {
            const hasCopy = options.some((opt) => opt?.key === 'copy');
            if (!hasCopy) {
              options.push({
                key: 'copy',
                extra: '',
              });
            }
          }

          // 处理帖子引用的标签
          if (Array.isArray(item.hash_tag)) {
            item.hash_tag = item.hash_tag.filter((tag) => tag?.type !== 'interact_vote');
          }

          // 收集原始图片信息供实况图缓存，并做画质增强
          if (Array.isArray(item.images_list) && item.images_list.length > 0) {
            cachedImages.push(...item.images_list);
            item.images_list = imageEnhance(item.images_list);
          }
        }
      }
      if (cachedImages.length > 0) {
        $.setdata(JSON.stringify(cachedImages), 'fmz200.xiaohongshu.feed.rsp');
        console.log(`已存储无水印信息♻️ (${cachedImages.length})`);
      }
    }

    if (url.includes('/note/live_photo/save')) {
      const rsp = $.getdata('fmz200.xiaohongshu.feed.rsp');
      const cache_body = safeParse(rsp);
      if (!Array.isArray(cache_body) || cache_body.length === 0) {
        console.log('实况缓存为空，放行原响应');
        finish(obj);
        return;
      }
      const new_data = [];
      for (const images of cache_body) {
        if (!images || !images.live_photo_file_id) continue;
        const stream = images.live_photo?.media?.stream;
        const best = selectBestStream(stream?.h265, stream?.h264);
        const videoId = images.live_photo?.media?.video_id;
        if (videoId && best?.master_url) {
          new_data.push({
            file_id: images.live_photo_file_id,
            video_id: videoId,
            url: best.master_url,
          });
        }
      }
      if (Array.isArray(obj?.data?.datas) && obj.data.datas.length > 0) {
        replaceUrlContent(obj.data.datas, new_data);
      } else if (new_data.length > 0) {
        obj = { code: 0, success: true, msg: 'fmz200创建响应体成功', data: { datas: new_data } };
      }
      console.log(`实况保存处理完成 (${new_data.length})`);
    }

    if (url.includes('/note/widgets')) {
      const item = [
        'cooperate_binds',
        'generic',
        'note_next_step',
        'widget_list',
        'goods_card',
        'goods_card_v2',
        'cooperate_comment_component',
        'widget_summary',
        'widgets_nbb',
        'widgets_ncb',
        'goods_card_comment_guide',
        'goods_comment_section_card',
      ];
      if (obj?.data && typeof obj.data === 'object') {
        for (const i of item) {
          delete obj.data[i];
        }
      }
    }

    if (url.includes('/note/videofeed')) {
      // 信息流 视频（兼容 v3/v4 等版本）
      const videoData = [];
      if (Array.isArray(obj?.data) && obj.data.length > 0) {
        for (const item of obj.data) {
          if (!item || typeof item !== 'object') continue;
          // 强制开启权限与去水印
          item.media_save_config = Object.assign(
            {},
            item.media_save_config && typeof item.media_save_config === 'object' ? item.media_save_config : {},
            {
              disable_save: false,
              disable_watermark: true,
              disable_weibo_cover: true,
            }
          );

          // 处理 function_switch (修复按钮置灰)
          if (Array.isArray(item.function_switch)) {
            for (const switchItem of item.function_switch) {
              if (switchItem && (switchItem.type === 'video_download' || switchItem.type === 'image_download')) {
                switchItem.enable = true;
                if ('reason' in switchItem) delete switchItem.reason;
              }
            }
          }

          // 添加下载按钮（如果未存在）
          if (Array.isArray(item.share_info?.function_entries) && item.share_info.function_entries.length > 0) {
            const hasDownload = item.share_info.function_entries.some((entry) => entry?.type === 'video_download');
            if (!hasDownload) {
              item.share_info.function_entries.unshift({ type: 'video_download' });
            }
          }

          // 提取最佳视频流 (分辨率相同优先选码率高的)
          const h265List = item?.video_info_v2?.media?.stream?.h265 || [];
          const h264List = item?.video_info_v2?.media?.stream?.h264 || [];
          const selectedStream = selectBestStream(h265List, h264List);
          if (item?.id && selectedStream?.master_url) {
            videoData.push({
              id: item.id,
              url: selectedStream.master_url,
            });
          }
        }
        if (videoData.length > 0) {
          $.setdata(JSON.stringify(videoData), 'redBookVideoFeed');
          console.log(`已缓存普通视频 ${videoData.length} 条`);
        }
      }
    }

    // 视频保存请求
    if (url.includes('/note/video/save')) {
      const videoFeed = safeParse($.getdata('redBookVideoFeed'));
      if (obj?.data && typeof obj.data === 'object') {
        if (obj.data.note_id && Array.isArray(videoFeed) && videoFeed.length > 0) {
          for (const item of videoFeed) {
            if (item?.id === obj.data.note_id && item?.url) {
              obj.data.download_url = item.url;
              break;
            }
          }
        }
        // 解除下载限制
        if (obj.data.disable) {
          delete obj.data.disable;
          delete obj.data.msg;
          obj.data.status = 2;
        }
      }
    }

    if (url.includes('/user/followings/followfeed')) {
      // 关注页信息流 可能感兴趣的人
      if (Array.isArray(obj?.data?.items) && obj.data.items.length > 0) {
        // 白名单并剔除广告
        obj.data.items = obj.data.items.filter((i) => i?.recommend_reason === 'friend_post' && !isFeedAd(i));
      }
    } else if (url.includes('/user/followings/dualfeed')) {
      // 9.60+ 新版关注页信息流（实测容器字段为 data.note_infos，同时兼容 data.items）
      for (const k of ['note_infos', 'items']) {
        if (Array.isArray(obj?.data?.[k]) && obj.data[k].length > 0) {
          obj.data[k] = obj.data[k].filter((i) => i?.recommend_reason !== 'recommend_user' && !isFeedAd(i));
        }
      }
    } else if (/\/followfeed(?:\?|$)/i.test(url)) {
      // 关注列表
      if (Array.isArray(obj?.data?.items) && obj.data.items.length > 0) {
        // recommend_user 可能感兴趣的人及广告
        obj.data.items = obj.data.items.filter((i) => i?.recommend_reason !== 'recommend_user' && !isFeedAd(i));
      }
    }

    if (url.includes('/recommend/user/follow_recommend')) {
      // 用户详情页 你可能感兴趣的人
      if (obj?.data?.title === '你可能感兴趣的人' && Array.isArray(obj?.data?.rec_users) && obj.data.rec_users.length > 0) {
        obj.data = {};
      }
    }

    if (/\/(?:homefeed|localfeed)(?:\?|$)/i.test(url)) {
      // 首页与同城信息流去广告（排除 /homefeed/categories、/localfeed/header 等子路径）
      if (Array.isArray(obj?.data)) {
        obj.data = cleanFeedItems(obj.data);
      } else if (obj?.data && typeof obj.data === 'object') {
        for (const k of ['items', 'notes', 'list']) {
          if (Array.isArray(obj.data[k])) {
            obj.data[k] = cleanFeedItems(obj.data[k]);
          }
        }
      }
    }

    // 加载评论区
    if (url.includes('/note/comment/list') || url.includes('/note/comment/sub_comments')) {
      if (obj.data) {
        replaceRedIdWithFmz200(obj.data);
      }
      const livePhotos = [];
      const commentVideos = [];
      let note_id = '';
      if (Array.isArray(obj.data?.comments) && obj.data.comments.length > 0) {
        note_id = obj.data.comments[0]?.note_id || '';
        for (const comment of obj.data.comments) {
          if (!comment || typeof comment !== 'object') continue;
          // comment_type: 0-文字，2-图片/live，3-表情包，5-视频
          fixCommentType(comment);
          extractLivePhotos(comment.pictures, livePhotos, comment.id);

          // 子评论处理
          if (Array.isArray(comment.sub_comments) && comment.sub_comments.length > 0) {
            for (const sub_comment of comment.sub_comments) {
              if (!sub_comment || typeof sub_comment !== 'object') continue;
              fixCommentType(sub_comment);
              extractLivePhotos(sub_comment.pictures, livePhotos, comment.id, '_sub');
            }
          }

          // 评论视频处理
          if (Array.isArray(comment.videos) && comment.videos.length > 0) {
            for (const video of comment.videos) {
              if (video?.video_id && video?.video_info) {
                const videoObj = typeof video.video_info === 'string'
                  ? safeParse(video.video_info)
                  : video.video_info;
                if (videoObj && typeof videoObj === 'object') {
                  const streams = selectBestStream(videoObj?.stream?.h265, videoObj?.stream?.h264);
                  if (streams?.master_url) {
                    commentVideos.push({
                      videId: video.video_id,
                      videoUrl: streams.master_url,
                      commentId: comment.id,
                      noteId: note_id,
                      width: streams.width,
                      height: streams.height,
                      bitrate: streams.video_bitrate,
                      hdr: streams.hdr_type === 1,
                    });
                  }
                }
              }
            }
          }
        }
      }
      // 存储评论实况照片
      if (livePhotos.length > 0) {
        const cached = safeParse($.getdata('fmz200.xiaohongshu.comments.rsp'));
        let commitsRsp;
        if (cached && cached.noteId === note_id && Array.isArray(cached.livePhotos)) {
          commitsRsp = {
            noteId: note_id,
            livePhotos: deduplicateLivePhotos(cached.livePhotos.concat(livePhotos)),
          };
        } else {
          commitsRsp = { noteId: note_id, livePhotos };
        }
        $.setdata(JSON.stringify(commitsRsp), 'fmz200.xiaohongshu.comments.rsp');
      }

      // 存储评论视频信息
      if (commentVideos.length > 0) {
        const cached = safeParse($.getdata('fmz200.xiaohongshu.comments.videos.rsp'));
        let videosCache;
        if (cached && cached.noteId === note_id && Array.isArray(cached.videos)) {
          videosCache = {
            noteId: note_id,
            videos: deduplicateLivePhotos(cached.videos.concat(commentVideos)),
          };
        } else {
          videosCache = { noteId: note_id, videos: commentVideos };
        }
        $.setdata(JSON.stringify(videosCache), 'fmz200.xiaohongshu.comments.videos.rsp');
      }
    }

    // 下载评论区live图/评论区视频（先查实况缓存，未命中再查视频缓存）
    if (url.includes('/interaction/comment/video/download')) {
      const targetVideoId = obj?.data?.video?.video_id;
      if (targetVideoId) {
        let matched = false;
        const commitsRsp = safeParse($.getdata('fmz200.xiaohongshu.comments.rsp'));
        if (Array.isArray(commitsRsp?.livePhotos)) {
          for (const item of commitsRsp.livePhotos) {
            if (item?.videId === targetVideoId && item?.videoUrl) {
              console.log('匹配到评论实况无水印链接');
              obj.data.video.video_url = item.videoUrl;
              matched = true;
              break;
            }
          }
        }
        if (!matched) {
          const commitsVideoRsp = safeParse($.getdata('fmz200.xiaohongshu.comments.videos.rsp'));
          if (Array.isArray(commitsVideoRsp?.videos)) {
            for (const item of commitsVideoRsp.videos) {
              if (item?.videId === targetVideoId && item?.videoUrl) {
                console.log('[commentVideos]匹配到无水印链接');
                obj.data.video.video_url = item.videoUrl;
                matched = true;
                break;
              }
            }
          }
        }
        if (!matched) {
          console.log(`没有[${targetVideoId}]的无水印地址`);
        }
      }
    }

    finish(obj);
  } catch (e) {
    console.log('[xiaohongshu] 脚本异常: ' + (e && e.stack ? e.stack : e));
    $done({});
  }
})();

// 小红书画质增强：加载2K分辨率的图片
function imageEnhance(imagesList) {
  if (!Array.isArray(imagesList)) {
    return imagesList;
  }

  let jsonStr;
  try {
    jsonStr = JSON.stringify(imagesList);
  } catch (e) {
    console.error('JSON stringify error: ', e);
    return imagesList;
  }

  const imageQuality = $.getdata('fmz200.xiaohongshu.imageQuality');
  if (imageQuality === 'original') {
    // 原始分辨率，PNG格式的图片，占用空间比较大
    jsonStr = jsonStr.replace(/\?imageView2\/2[^&"]*(?:&redImage\/frame\/0)/g, '?imageView2/0/format/png&redImage/frame/0');
  } else {
    // 高像素输出
    jsonStr = jsonStr.replace(/imageView2\/2\/w\/\d+\/format/g, 'imageView2/2/w/2160/format');
    jsonStr = jsonStr.replace(/imageView2\/2\/h\/\d+\/format/g, 'imageView2/2/h/2160/format');
  }

  const parsed = safeParse(jsonStr);
  return Array.isArray(parsed) ? parsed : imagesList;
}

function replaceUrlContent(collectionA, collectionB) {
  console.log('替换无水印的URL');
  const videoBaseRegex = /(.*\.(mp4|mov|webm|m3u8|ts|avi|mkv|flv))/i;

  collectionA.forEach((itemA) => {
    if (!itemA || typeof itemA !== 'object') return;
    const itemB = collectionB.find((b) => b.file_id === itemA.file_id);
    if (itemB && itemB.url) {
      console.log(`file_id：${itemA.file_id}匹配到无水印链接`);
      if (itemA.url !== '') {
        const match = itemB.url.match(videoBaseRegex);
        itemA.url = match ? match[1] : itemB.url;
      } else {
        itemA.url = itemB.url;
      }
      itemA.author = '@fmz200';
    }
  });
}

function deduplicateLivePhotos(livePhotos) {
  const seen = new Map();
  return livePhotos.filter((item) => {
    if (!item || seen.has(item.videId)) {
      return false;
    }
    seen.set(item.videId, true);
    return true;
  });
}

function replaceRedIdWithFmz200(obj) {
  if (Array.isArray(obj)) {
    obj.forEach((item) => replaceRedIdWithFmz200(item));
  } else if (typeof obj === 'object' && obj !== null) {
    if ('red_id' in obj) {
      obj.fmz200 = obj.red_id; // 创建新属性fmz200
      delete obj.red_id; // 删除旧属性red_id
    }
    Object.keys(obj).forEach((key) => {
      replaceRedIdWithFmz200(obj[key]);
    });
  }
}

/**
 * 从流列表中选择最佳流（优先 H265，降级 H264）
 * @param {Array} h265List - H265 流列表
 * @param {Array} h264List - H264 流列表
 * @returns {Object|null} - 选中的流对象或 null
 */
function selectBestStream(h265List, h264List) {
  const sortStream = (a, b) => {
    const resA = (a.width || 0) * (a.height || 0);
    const resB = (b.width || 0) * (b.height || 0);
    if (resB !== resA) return resB - resA;
    return (b.avg_bitrate || 0) - (a.avg_bitrate || 0);
  };

  const selectFromList = (list) => {
    if (!Array.isArray(list) || list.length === 0) return null;
    const sorted = list.filter((v) => v && !!v.master_url).sort(sortStream);
    return sorted.length > 0 ? sorted[0] : null;
  };

  return selectFromList(h265List) || selectFromList(h264List);
}

/**
 * 修复评论类型（3->2, 1->0）
 * @param {Object} comment - 评论对象
 */
function fixCommentType(comment) {
  if (comment.comment_type === 3) {
    comment.comment_type = 2;
  }
  if (comment.media_source_type === 1) {
    comment.media_source_type = 0;
  }
}

/**
 * 从图片列表中提取live照片
 * @param {Array} pictures - 图片列表
 * @param {Array} livePhotos - live照片数组（会被修改）
 * @param {string} commentId - 评论ID
 * @param {string} prefix - 日志前缀
 */
function extractLivePhotos(pictures, livePhotos, commentId, prefix = '') {
  if (!Array.isArray(pictures) || pictures.length === 0) return;
  for (const picture of pictures) {
    if (picture && picture.video_id && picture.video_info) {
      const picObj = typeof picture.video_info === 'string'
        ? safeParse(picture.video_info)
        : picture.video_info;
      if (!picObj || typeof picObj !== 'object') continue;
      const bestStream = selectBestStream(picObj.stream?.h265, picObj.stream?.h264);
      if (bestStream?.master_url) {
        livePhotos.push({
          videId: picture.video_id,
          videoUrl: bestStream.master_url,
          commentId,
          prefix,
        });
      }
    }
  }
}

function Env(t, e) { class s { constructor(t) { this.env = t } send(t, e = "GET") { t = "string" == typeof t ? { url: t } : t; let s = this.get; return "POST" === e && (s = this.post), new Promise((e, i) => { s.call(this, t, (t, s, r) => { t ? i(t) : e(s) }) }) } get(t) { return this.send.call(this.env, t) } post(t) { return this.send.call(this.env, t, "POST") } } return new class { constructor(t, e) { this.name = t, this.http = new s(this), this.data = null, this.dataFile = "box.dat", this.logs = [], this.isMute = !1, this.isNeedRewrite = !1, this.logSeparator = "\n", this.encoding = "utf-8", this.startTime = (new Date).getTime(), Object.assign(this, e), this.log("", `\ud83d\udd14${this.name}, \u5f00\u59cb!`) } isNode() { return "undefined" != typeof module && !!module.exports } isQuanX() { return "undefined" != typeof $task } isSurge() { return "undefined" != typeof $httpClient && "undefined" == typeof $loon } isLoon() { return "undefined" != typeof $loon } isShadowrocket() { return "undefined" != typeof $rocket } isStash() { return "undefined" != typeof $environment && $environment["stash-version"] } toObj(t, e = null) { try { return JSON.parse(t) } catch { return e } } toStr(t, e = null) { try { return JSON.stringify(t) } catch { return e } } getjson(t, e) { let s = e; const i = this.getdata(t); if (i) try { s = JSON.parse(this.getdata(t)) } catch { } return s } setjson(t, e) { try { return this.setdata(JSON.stringify(t), e) } catch { return !1 } } getScript(t) { return new Promise(e => { this.get({ url: t }, (t, s, i) => e(i)) }) } runScript(t, e) { return new Promise(s => { let i = this.getdata("@chavy_boxjs_userCfgs.httpapi"); i = i ? i.replace(/\n/g, "").trim() : i; let r = this.getdata("@chavy_boxjs_userCfgs.httpapi_timeout"); r = r ? 1 * r : 20, r = e && e.timeout ? e.timeout : r; const [o, a] = i.split("@"), n = { url: `http://${a}/v1/scripting/evaluate`, body: { script_text: t, mock_type: "cron", timeout: r }, headers: { "X-Key": o, Accept: "*/*" } }; this.post(n, (t, e, i) => s(i)) }).catch(t => this.logErr(t)) } loaddata() { if (!this.isNode()) return {}; { this.fs = this.fs ? this.fs : require("fs"), this.path = this.path ? this.path : require("path"); const t = this.path.resolve(this.dataFile), e = this.path.resolve(process.cwd(), this.dataFile), s = this.fs.existsSync(t), i = !s && this.fs.existsSync(e); if (!s && !i) return {}; { const i = s ? t : e; try { return JSON.parse(this.fs.readFileSync(i)) } catch (t) { return {} } } } } writedata() { if (this.isNode()) { this.fs = this.fs ? this.fs : require("fs"), this.path = this.path ? this.path : require("path"); const t = this.path.resolve(this.dataFile), e = this.path.resolve(process.cwd(), this.dataFile), s = this.fs.existsSync(t), i = !s && this.fs.existsSync(e), r = JSON.stringify(this.data); s ? this.fs.writeFileSync(t, r) : i ? this.fs.writeFileSync(e, r) : this.fs.writeFileSync(t, r) } } lodash_get(t, e, s) { const i = e.replace(/\[(\d+)\]/g, ".$1").split("."); let r = t; for (const t of i) if (r = Object(r)[t], void 0 === r) return s; return r } lodash_set(t, e, s) { return Object(t) !== t ? t : (Array.isArray(e) || (e = e.toString().match(/[^.[\]]+/g) || []), e.slice(0, -1).reduce((t, s, i) => Object(t[s]) === t[s] ? t[s] : t[s] = Math.abs(e[i + 1]) >> 0 == +e[i + 1] ? [] : {}, t)[e[e.length - 1]] = s, t) } getdata(t) { let e = this.getval(t); if (/^@/.test(t)) { const [, s, i] = /^@(.*?)\.(.*?)$/.exec(t), r = s ? this.getval(s) : ""; if (r) try { const t = JSON.parse(r); e = t ? this.lodash_get(t, i, "") : e } catch (t) { e = "" } } return e } setdata(t, e) { let s = !1; if (/^@/.test(e)) { const [, i, r] = /^@(.*?)\.(.*?)$/.exec(e), o = this.getval(i), a = i ? "null" === o ? null : o || "{}" : "{}"; try { const e = JSON.parse(a); this.lodash_set(e, r, t), s = this.setval(JSON.stringify(e), i) } catch (e) { const o = {}; this.lodash_set(o, r, t), s = this.setval(JSON.stringify(o), i) } } else s = this.setval(t, e); return s } getval(t) { return this.isSurge() || this.isLoon() ? $persistentStore.read(t) : this.isQuanX() ? $prefs.valueForKey(t) : this.isNode() ? (this.data = this.loaddata(), this.data[t]) : this.data && this.data[t] || null } setval(t, e) { return this.isSurge() || this.isLoon() ? $persistentStore.write(t, e) : this.isQuanX() ? $prefs.setValueForKey(t, e) : this.isNode() ? (this.data = this.loaddata(), this.data[e] = t, this.writedata(), !0) : this.data && this.data[e] || null } initGotEnv(t) { this.got = this.got ? this.got : require("got"), this.cktough = this.cktough ? this.cktough : require("tough-cookie"), this.ckjar = this.ckjar ? this.ckjar : new this.cktough.CookieJar, t && (t.headers = t.headers ? t.headers : {}, void 0 === t.headers.Cookie && void 0 === t.cookieJar && (t.cookieJar = this.ckjar)) } get(t, e = (() => { })) { if (t.headers && (delete t.headers["Content-Type"], delete t.headers["Content-Length"]), this.isSurge() || this.isLoon()) this.isSurge() && this.isNeedRewrite && (t.headers = t.headers || {}, Object.assign(t.headers, { "X-Surge-Skip-Scripting": !1 })), $httpClient.get(t, (t, s, i) => { !t && s && (s.body = i, s.statusCode = s.status ? s.status : s.statusCode, s.status = s.statusCode), e(t, s, i) }); else if (this.isQuanX()) this.isNeedRewrite && (t.opts = t.opts || {}, Object.assign(t.opts, { hints: !1 })), $task.fetch(t).then(t => { const { statusCode: s, statusCode: i, headers: r, body: o } = t; e(null, { status: s, statusCode: i, headers: r, body: o }, o) }, t => e(t && t.error || "UndefinedError")); else if (this.isNode()) { let s = require("iconv-lite"); this.initGotEnv(t), this.got(t).on("redirect", (t, e) => { try { if (t.headers["set-cookie"]) { const s = t.headers["set-cookie"].map(this.cktough.Cookie.parse).toString(); s && this.ckjar.setCookieSync(s, null), e.cookieJar = this.ckjar } } catch (t) { this.logErr(t) } }).then(t => { const { statusCode: i, statusCode: r, headers: o, rawBody: a } = t, n = s.decode(a, this.encoding); e(null, { status: i, statusCode: r, headers: o, rawBody: a, body: n }, n) }, t => { const { message: i, response: r } = t; e(i, r, r && s.decode(r.rawBody, this.encoding)) }) } } post(t, e = (() => { })) { const s = t.method ? t.method.toLocaleLowerCase() : "post"; if (t.body && t.headers && !t.headers["Content-Type"] && (t.headers["Content-Type"] = "application/x-www-form-urlencoded"), t.headers && delete t.headers["Content-Length"], this.isSurge() || this.isLoon()) this.isSurge() && this.isNeedRewrite && (t.headers = t.headers || {}, Object.assign(t.headers, { "X-Surge-Skip-Scripting": !1 })), $httpClient[s](t, (t, s, i) => { !t && s && (s.body = i, s.statusCode = s.status ? s.status : s.statusCode, s.status = s.statusCode), e(t, s, i) }); else if (this.isQuanX()) t.method = s, this.isNeedRewrite && (t.opts = t.opts || {}, Object.assign(t.opts, { hints: !1 })), $task.fetch(t).then(t => { const { statusCode: s, statusCode: i, headers: r, body: o } = t; e(null, { status: s, statusCode: i, headers: r, body: o }, o) }, t => e(t && t.error || "UndefinedError")); else if (this.isNode()) { let i = require("iconv-lite"); this.initGotEnv(t); const { url: r, ...o } = t; this.got[s](r, o).then(t => { const { statusCode: s, statusCode: r, headers: o, rawBody: a } = t, n = i.decode(a, this.encoding); e(null, { status: s, statusCode: r, headers: o, rawBody: a, body: n }, n) }, t => { const { message: s, response: r } = t; e(s, r, r && i.decode(r.rawBody, this.encoding)) }) } } time(t, e = null) { const s = e ? new Date(e) : new Date; let i = { "M+": s.getMonth() + 1, "d+": s.getDate(), "H+": s.getHours(), "m+": s.getMinutes(), "s+": s.getSeconds(), "q+": Math.floor((s.getMonth() + 3) / 3), S: s.getMilliseconds() }; /(y+)/.test(t) && (t = t.replace(RegExp.$1, (s.getFullYear() + "").substr(4 - RegExp.$1.length))); for (let e in i) new RegExp("(" + e + ")").test(t) && (t = t.replace(RegExp.$1, 1 == RegExp.$1.length ? i[e] : ("00" + i[e]).substr(("" + i[e]).length))); return t } msg(e = t, s = "", i = "", r) { const o = t => { if (!t) return t; if ("string" == typeof t) return this.isLoon() ? t : this.isQuanX() ? { "open-url": t } : this.isSurge() ? { url: t } : void 0; if ("object" == typeof t) { if (this.isLoon()) { let e = t.openUrl || t.url || t["open-url"], s = t.mediaUrl || t["media-url"]; return { openUrl: e, mediaUrl: s } } if (this.isQuanX()) { let e = t["open-url"] || t.url || t.openUrl, s = t["media-url"] || t.mediaUrl, i = t["update-pasteboard"] || t.updatePasteboard; return { "open-url": e, "media-url": s, "update-pasteboard": i } } if (this.isSurge()) { let e = t.url || t.openUrl || t["open-url"]; return { url: e } } } }; if (this.isMute || (this.isSurge() || this.isLoon() ? $notification.post(e, s, i, o(r)) : this.isQuanX() && $notify(e, s, i, o(r))), !this.isMuteLog) { let t = ["", "==============\ud83d\udce3\u7cfb\u7edf\u901a\u77e5\ud83d\udce3=============="]; t.push(e), s && t.push(s), i && t.push(i), console.log(t.join("\n")), this.logs = this.logs.concat(t) } } log(...t) { t.length > 0 && (this.logs = [...this.logs, ...t]), console.log(t.join(this.logSeparator)) } logErr(t, e) { const s = !this.isSurge() && !this.isQuanX() && !this.isLoon(); s ? this.log("", `\u2757\ufe0f${this.name}, \u9519\u8bef!`, t.stack) : this.log("", `\u2757\ufe0f${this.name}, \u9519\u8bef!`, t) } wait(t) { return new Promise(e => setTimeout(e, t)) } done(t = {}) { const e = (new Date).getTime(), s = (e - this.startTime) / 1e3; this.log("", `\ud83d\udd14${this.name}, \u7ed3\u675f! \ud83d\udd5b ${s} \u79d2`), this.log(), this.isSurge() || this.isQuanX() || this.isLoon() ? $done(t) : this.isNode() && process.exit(1) } }(t, e) }
