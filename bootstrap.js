(() => {
    const loadScript = (src, options = {}) => {
        const script = document.createElement('script');
        script.src = src;
        Object.assign(script, options);
        document.head.appendChild(script);
    };

    window.va = window.va || function () {
        (window.vaq = window.vaq || []).push(arguments);
    };
    loadScript('/_vercel/insights/script.js', { defer: true });

    if (document.body.classList.contains('calculator-page')) {
        loadScript(
            'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3219678174256241',
            { async: true, crossOrigin: 'anonymous' }
        );
    }
})();
