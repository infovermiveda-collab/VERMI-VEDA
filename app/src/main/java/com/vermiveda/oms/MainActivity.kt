package com.vermiveda.oms

import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.URLUtil
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast

class MainActivity : Activity() {
 private lateinit var webView: WebView
 private val homeUrl = "https://order.vermiveda.com/"

 @SuppressLint("SetJavaScriptEnabled")
 override fun onCreate(savedInstanceState: Bundle?) {
  super.onCreate(savedInstanceState)
  webView = WebView(this)
  setContentView(webView)
  webView.settings.apply {
   javaScriptEnabled = true
   domStorageEnabled = true
   databaseEnabled = true
   loadsImagesAutomatically = true
   javaScriptCanOpenWindowsAutomatically = true
   setSupportMultipleWindows(false)
   allowFileAccess = false
   allowContentAccess = false
   userAgentString = "$userAgentString VermiVedaOMS/1.0"
  }
  CookieManager.getInstance().setAcceptCookie(true)
  CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false)
  webView.webChromeClient = WebChromeClient()
  webView.webViewClient = object : WebViewClient() {
   override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
    val uri = request.url
    val scheme = uri.scheme ?: return false
    if (scheme == "tel" || scheme == "mailto" || uri.host == "wa.me" || uri.host == "api.whatsapp.com" || uri.host == "whatsapp.com") return openExternal(uri)
    return scheme != "https" && scheme != "http"
   }
   override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
    if (request.isForMainFrame) Toast.makeText(this@MainActivity, "Unable to load OMS. Check your internet connection.", Toast.LENGTH_LONG).show()
   }
   override fun onPageFinished(view: WebView, url: String) {
    super.onPageFinished(view, url)
    view.evaluateJavascript("(function(){if(window.__vvNativeCaseSwipe)return;window.__vvNativeCaseSwipe=true;var idx=0,root=null,sx=0,sy=0;function setup(){var list=document.querySelector('.fe-delivery-list');if(!list)return;var cards=Array.from(list.querySelectorAll(':scope > .fe-delivery-card'));if(!cards.length)return;if(root!==list){root=list;idx=0;}idx=Math.max(0,Math.min(idx,cards.length-1));list.style.display='block';list.style.maxWidth='620px';list.style.margin='0 auto';cards.forEach(function(card,n){card.style.display=n===idx?'block':'none';card.style.padding='22px';card.style.minHeight='350px';card.style.borderRadius='20px';card.style.touchAction='pan-y';});var nav=document.getElementById('vvNativeCaseNav');if(!nav){nav=document.createElement('div');nav.id='vvNativeCaseNav';nav.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:10px;margin:14px auto;max-width:620px';list.parentNode.insertBefore(nav,list.nextSibling);}nav.innerHTML='<button type=\"button\" id=\"vvCasePrev\">← Previous</button><b style=\"font-size:11px;color:#66736a\">CASE '+(idx+1)+' OF '+cards.length+'</b><button type=\"button\" id=\"vvCaseNext\">Next case →</button>';nav.querySelector('#vvCasePrev').disabled=idx===0;nav.querySelector('#vvCaseNext').disabled=idx===cards.length-1;nav.querySelector('#vvCasePrev').onclick=function(){idx=Math.max(0,idx-1);setup()};nav.querySelector('#vvCaseNext').onclick=function(){idx=Math.min(cards.length-1,idx+1);setup()};list.ontouchstart=function(e){sx=e.changedTouches[0].clientX;sy=e.changedTouches[0].clientY};list.ontouchend=function(e){var dx=e.changedTouches[0].clientX-sx,dy=e.changedTouches[0].clientY-sy;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.2){idx=Math.max(0,Math.min(cards.length-1,idx+(dx<0?1:-1)));setup()}};}var timer;new MutationObserver(function(){clearTimeout(timer);timer=setTimeout(setup,120)}).observe(document.body,{childList:true,subtree:true});setInterval(setup,1200);setup();})();", null)
   }
  }
  webView.setDownloadListener(DownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
   try {
    val filename = URLUtil.guessFileName(url, contentDisposition, mimeType)
    val request = DownloadManager.Request(Uri.parse(url))
    request.setMimeType(mimeType)
    request.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url) ?: "")
    request.addRequestHeader("User-Agent", userAgent)
    request.setTitle(filename)
    request.setDescription("Downloading Vermi Veda OMS report")
    request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
    request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename)
    (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
    Toast.makeText(this, "Download started", Toast.LENGTH_SHORT).show()
   } catch (_: Exception) { Toast.makeText(this, "Download could not be started", Toast.LENGTH_LONG).show() }
  })
  if (savedInstanceState == null) webView.loadUrl(homeUrl) else webView.restoreState(savedInstanceState)
 }

 private fun openExternal(uri: Uri): Boolean {
  return try { startActivity(Intent(Intent.ACTION_VIEW, uri)); true }
  catch (_: ActivityNotFoundException) { Toast.makeText(this, "No app available to open this link", Toast.LENGTH_SHORT).show(); true }
 }
 override fun onSaveInstanceState(outState: Bundle) { webView.saveState(outState); super.onSaveInstanceState(outState) }
 @Deprecated("Deprecated in Android")
 override fun onBackPressed() { if (::webView.isInitialized && webView.canGoBack()) webView.goBack() else super.onBackPressed() }
 override fun onDestroy() { if (::webView.isInitialized) webView.destroy(); super.onDestroy() }
}
